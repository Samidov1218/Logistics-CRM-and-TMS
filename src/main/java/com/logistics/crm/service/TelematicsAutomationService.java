package com.logistics.crm.service;

import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.CompanySettings;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.entity.ShipmentHistory;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.repository.ShipmentHistoryRepository;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.util.DistanceCalculatorUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/**
 * Real GPS (DriverService) və Demo Simulyator (DemoSimulatorService) üçün vahid telematika avtomatlaşma servisi.
 * 1) Təyinat nöqtəsinin 3.0 km geofence-inə daxil olanda idempotent arrivedAtDestinationAt qeydi
 * 2) Hərəkət aşkarlananda + 6.0 km yükləmə geofence-ində (eyni şəhərdə boşaltma gözləmirsə) avtomatik ON_ROUTE (Yoldadır) keçidi
 */
@Service
@RequiredArgsConstructor
public class TelematicsAutomationService {

    public static final double MIN_MOVEMENT_SPEED_KMH = 15.0;
    public static final double PICKUP_GEOFENCE_RADIUS_KM = 6.0;
    public static final double DESTINATION_GEOFENCE_RADIUS_KM = 3.0;

    private static final Set<ShipmentStatus> PRE_TRANSIT_STATUSES = EnumSet.of(
            ShipmentStatus.SCHEDULED,
            ShipmentStatus.PENDING
    );

    private static final Set<ShipmentStatus> IN_TRANSIT_STATUSES = EnumSet.of(
            ShipmentStatus.ON_ROUTE,
            ShipmentStatus.TRANSIT,
            ShipmentStatus.AT_BORDER,
            ShipmentStatus.CUSTOMS_CLEARANCE,
            ShipmentStatus.SERVICING
    );

    private static final List<ShipmentStatus> MONITORED_STATUSES = List.of(
            ShipmentStatus.PENDING,
            ShipmentStatus.SCHEDULED,
            ShipmentStatus.ON_ROUTE,
            ShipmentStatus.TRANSIT,
            ShipmentStatus.AT_BORDER,
            ShipmentStatus.CUSTOMS_CLEARANCE,
            ShipmentStatus.SERVICING
    );

    public static final String AUTO_DEPARTURE_HISTORY_DESC =
            "Nəqliyyat vasitəsi hərəkətə başladı — avtomatik yola çıxış qeydə alındı.";
    public static final String DESTINATION_ARRIVAL_HISTORY_DESC =
            "Nəqliyyat vasitəsi təyinat məntəqəsinə çatdı — boşaltma gözlənilir.";

    private final ShipmentRepository shipmentRepository;
    private final ShipmentHistoryRepository historyRepository;
    private final CompanySettingsService companySettingsService;
    private final TachographService tachographService;
    private final Clock clock;

    public record TelematicsUpdateResult(
            List<Long> autoDepartedShipmentIds,
            List<Long> arrivedDeliveryShipmentIds,
            List<String> arrivedDeliveryLabels
    ) {
        public static TelematicsUpdateResult empty() {
            return new TelematicsUpdateResult(List.of(), List.of(), List.of());
        }
    }

    @Transactional
    public TelematicsUpdateResult processDriverLocationUpdate(
            Driver driver,
            Double prevLat,
            Double prevLng,
            double newLat,
            double newLng,
            Double speedKmh
    ) {
        if (driver == null || driver.getCompany() == null) {
            return TelematicsUpdateResult.empty();
        }

        Company company = driver.getCompany();
        Long companyId = company.getId();
        boolean resting = Boolean.TRUE.equals(driver.getIsResting());
        LocalDateTime now = LocalDateTime.now(clock);

        List<Shipment> monitoredShipments = shipmentRepository.findByDriverIdAndCompanyIdAndStatusIn(
                driver.getId(),
                companyId,
                MONITORED_STATUSES
        );
        if (monitoredShipments.isEmpty()) {
            return TelematicsUpdateResult.empty();
        }

        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        List<Long> autoDepartedIds = new ArrayList<>();
        List<Long> arrivedDeliveryIds = new ArrayList<>();
        List<String> arrivedDeliveryLabels = new ArrayList<>();
        List<Shipment> blockingUnloadDeliveries = new ArrayList<>();

        // Mexanizm 1: Təyinata çatma geofence-i (3.0 km) — artıq yola çıxmış, terminal olmayan aktiv yüklər (idempotent)
        for (Shipment shipment : monitoredShipments) {
            if (!IN_TRANSIT_STATUSES.contains(shipment.getStatus())) {
                continue;
            }
            if (shipment.getLatitude() == null || shipment.getLongitude() == null) {
                continue;
            }

            double distToDestKm = distancePointToSegmentKm(
                    prevLat, prevLng, newLat, newLng,
                    shipment.getLatitude(), shipment.getLongitude()
            );

            if (distToDestKm <= DESTINATION_GEOFENCE_RADIUS_KM) {
                boolean newlyArrived = shipment.getArrivedAtDestinationAt() == null;
                if (newlyArrived) {
                    shipment.setArrivedAtDestinationAt(now);
                    shipmentRepository.save(shipment);
                    historyRepository.save(ShipmentHistory.builder()
                            .shipment(shipment)
                            .status(shipment.getStatus())
                            .description(DESTINATION_ARRIVAL_HISTORY_DESC)
                            .timestamp(now)
                            .build());
                }
                arrivedDeliveryIds.add(shipment.getId());
                if (shipment.getDestination() != null && !shipment.getDestination().isBlank()) {
                    arrivedDeliveryLabels.add(shipment.getDestination());
                } else if (shipment.getTrackingNumber() != null) {
                    arrivedDeliveryLabels.add(shipment.getTrackingNumber());
                }

                // Eyni şəhərdə boşaltma yeni başlayıbsa və ya maşın hələ boşaltma zonasının içindədirsə handover gözləməsini saxla
                double distNewToDestKm = DistanceCalculatorUtil.calculateDistance(
                        newLat, newLng, shipment.getLatitude(), shipment.getLongitude()
                );
                if (newlyArrived || distNewToDestKm <= DESTINATION_GEOFENCE_RADIUS_KM) {
                    blockingUnloadDeliveries.add(shipment);
                }
            }
        }

        // Mexanizm 2: Hərəkət aşkarlananda (speed >= 15 km/s, !resting) 6.0 km yükləmə geofence-ində avtomatik ON_ROUTE
        // Handover qaydası: eyni şəhərdə boşaldılmağı gözləyən aktiv yük varsa növbəti yük vaxtından əvvəl Yoldadır olmur.
        boolean isMoving = !resting && speedKmh != null && speedKmh >= MIN_MOVEMENT_SPEED_KMH;
        if (isMoving) {
            boolean anyStarted = false;

            for (Shipment shipment : monitoredShipments) {
                if (!PRE_TRANSIT_STATUSES.contains(shipment.getStatus())) {
                    continue;
                }

                Double pickupLat;
                Double pickupLng;
                if (shipment.getOriginLatitude() != null && shipment.getOriginLongitude() != null) {
                    pickupLat = shipment.getOriginLatitude();
                    pickupLng = shipment.getOriginLongitude();
                } else if (settings.getWarehouseLatitude() != null && settings.getWarehouseLongitude() != null) {
                    pickupLat = settings.getWarehouseLatitude();
                    pickupLng = settings.getWarehouseLongitude();
                } else {
                    pickupLat = null;
                    pickupLng = null;
                }

                boolean withinPickupZone;
                boolean blockedBySameCityUnloading;
                if (pickupLat != null && pickupLng != null) {
                    double distKm = distancePointToSegmentKm(
                            prevLat, prevLng, newLat, newLng,
                            pickupLat, pickupLng
                    );
                    withinPickupZone = distKm <= PICKUP_GEOFENCE_RADIUS_KM;
                    final double resolvedPickupLat = pickupLat;
                    final double resolvedPickupLng = pickupLng;
                    blockedBySameCityUnloading = blockingUnloadDeliveries.stream()
                            .anyMatch(d -> !d.getId().equals(shipment.getId())
                                    && DistanceCalculatorUtil.calculateDistance(
                                            d.getLatitude(), d.getLongitude(),
                                            resolvedPickupLat, resolvedPickupLng
                                    ) <= PICKUP_GEOFENCE_RADIUS_KM);
                } else {
                    withinPickupZone = true;
                    blockedBySameCityUnloading = !blockingUnloadDeliveries.isEmpty();
                }

                if (withinPickupZone && !blockedBySameCityUnloading) {
                    shipment.setStatus(ShipmentStatus.ON_ROUTE);
                    shipmentRepository.save(shipment);
                    historyRepository.save(ShipmentHistory.builder()
                            .shipment(shipment)
                            .status(ShipmentStatus.ON_ROUTE)
                            .description(AUTO_DEPARTURE_HISTORY_DESC)
                            .timestamp(now)
                            .build());
                    autoDepartedIds.add(shipment.getId());
                    anyStarted = true;
                }
            }

            if (anyStarted) {
                tachographService.startDrivingSessionIfNeeded(driver);
            }
        }

        return new TelematicsUpdateResult(
                List.copyOf(autoDepartedIds),
                List.copyOf(arrivedDeliveryIds),
                List.copyOf(arrivedDeliveryLabels)
        );
    }

    /**
     * Hədəf nöqtənin (targetLat, targetLng) cari koordinata və ya (prev -> new) hərəkət xətt parçasına ən yaxın məsafəsini (km) hesablayır.
     */
    public static double distancePointToSegmentKm(
            Double prevLat,
            Double prevLng,
            double newLat,
            double newLng,
            double targetLat,
            double targetLng
    ) {
        if (prevLat == null || prevLng == null) {
            return DistanceCalculatorUtil.calculateDistance(newLat, newLng, targetLat, targetLng);
        }

        double cosLat = Math.cos(Math.toRadians(targetLat));
        double ax = prevLng * cosLat;
        double ay = prevLat;
        double bx = newLng * cosLat;
        double by = newLat;
        double px = targetLng * cosLat;
        double py = targetLat;

        double dx = bx - ax;
        double dy = by - ay;
        double lenSq = dx * dx + dy * dy;

        double t = (lenSq < 1e-12)
                ? 0.0
                : Math.max(0.0, Math.min(1.0, ((px - ax) * dx + (py - ay) * dy) / lenSq));

        double closestLat = prevLat + t * (newLat - prevLat);
        double closestLng = prevLng + t * (newLng - prevLng);

        return DistanceCalculatorUtil.calculateDistance(closestLat, closestLng, targetLat, targetLng);
    }
}
