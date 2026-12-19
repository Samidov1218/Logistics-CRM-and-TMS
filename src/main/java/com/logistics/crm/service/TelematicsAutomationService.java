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
import java.util.List;

/**
 * Real GPS (DriverService) və Demo Simulyator (DemoSimulatorService) üçün vahid telematika avtomatlaşma servisi.
 * 1) Hərəkət aşkarlananda + 5.0 km yükləmə geofence-ində avtomatik ON_ROUTE (Yoldadır) keçidi
 * 2) Təyinat nöqtəsinin 2.0 km geofence-inə daxil olanda idempotent arrivedAtDestinationAt qeydi
 */
@Service
@RequiredArgsConstructor
public class TelematicsAutomationService {

    public static final double MIN_MOVEMENT_SPEED_KMH = 15.0;
    public static final double PICKUP_GEOFENCE_RADIUS_KM = 5.0;
    public static final double DESTINATION_GEOFENCE_RADIUS_KM = 2.0;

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

        List<Shipment> activeShipments = shipmentRepository.findByDriverIdAndCompanyIdAndStatusIn(
                driver.getId(),
                companyId,
                new ArrayList<>(ShipmentStatus.ACTIVE)
        );
        if (activeShipments.isEmpty()) {
            return TelematicsUpdateResult.empty();
        }

        List<Long> autoDepartedIds = new ArrayList<>();
        List<Long> arrivedDeliveryIds = new ArrayList<>();
        List<String> arrivedDeliveryLabels = new ArrayList<>();

        // Mexanizm 1: Hərəkət aşkarlananda (speed >= 15 km/s, !resting) 5.0 km yükləmə geofence-ində avtomatik ON_ROUTE
        boolean isMoving = !resting && speedKmh != null && speedKmh >= MIN_MOVEMENT_SPEED_KMH;
        if (isMoving) {
            CompanySettings settings = companySettingsService.getEffectiveSettings(company);
            boolean anyStarted = false;

            for (Shipment shipment : activeShipments) {
                if (shipment.getStatus() != ShipmentStatus.SCHEDULED) {
                    continue;
                }

                boolean withinPickupZone;
                if (shipment.getOriginLatitude() != null && shipment.getOriginLongitude() != null) {
                    double distKm = distancePointToSegmentKm(
                            prevLat, prevLng, newLat, newLng,
                            shipment.getOriginLatitude(), shipment.getOriginLongitude()
                    );
                    withinPickupZone = distKm <= PICKUP_GEOFENCE_RADIUS_KM;
                } else if (settings.getWarehouseLatitude() != null && settings.getWarehouseLongitude() != null) {
                    double distKm = distancePointToSegmentKm(
                            prevLat, prevLng, newLat, newLng,
                            settings.getWarehouseLatitude(), settings.getWarehouseLongitude()
                    );
                    withinPickupZone = distKm <= PICKUP_GEOFENCE_RADIUS_KM;
                } else {
                    withinPickupZone = true;
                }

                if (withinPickupZone) {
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

        // Mexanizm 3: Təyinata çatma geofence-i (2.0 km) — yalnız yola çıxmış aktiv yüklər, idempotent, statusu DƏYİŞMİR
        for (Shipment shipment : activeShipments) {
            if (shipment.getStatus() == ShipmentStatus.SCHEDULED || shipment.getStatus() == ShipmentStatus.PENDING) {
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
                if (shipment.getArrivedAtDestinationAt() == null) {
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
