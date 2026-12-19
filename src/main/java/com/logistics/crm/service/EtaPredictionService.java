package com.logistics.crm.service;

import com.logistics.crm.dto.dispatch.EtaPredictionDto;
import com.logistics.crm.dto.tachograph.TachographStatusDto;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.CompanySettings;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.enums.DelayRiskLevel;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.util.DistanceCalculatorUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.NoSuchElementException;

@Service
@RequiredArgsConstructor
public class EtaPredictionService {

    private static final double DEFAULT_TRUCK_SPEED_KMH = 60.0;
    private static final double MIN_LIVE_SPEED_KMH = 15.0;
    private static final double MAX_LIVE_SPEED_KMH = 90.0;
    private static final long AT_RISK_BUFFER_MINUTES = 30L;

    private final ShipmentRepository shipmentRepository;
    private final CurrentUserService currentUserService;
    private final CompanySettingsService companySettingsService;
    private final ShipmentService shipmentService;
    private final TachographService tachographService;
    private final Clock clock;

    @Transactional(readOnly = true)
    public EtaPredictionDto getEtaPrediction(Long shipmentId) {
        Company company = currentUserService.getCurrentCompany();
        Shipment shipment = shipmentRepository.findByIdAndCompanyId(shipmentId, company.getId())
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə yük tapılmadı: " + shipmentId));

        shipmentService.assertShipmentAccess(shipment);

        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        return buildPrediction(shipment, company.getId(), settings, LocalDateTime.now(clock));
    }

    @Transactional(readOnly = true)
    public List<EtaPredictionDto> getCompanyDelayRisks() {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        LocalDateTime now = LocalDateTime.now(clock);

        List<Shipment> activeShipments = shipmentRepository.findByCompanyIdAndStatusIn(
                company.getId(), ShipmentStatus.ACTIVE
        );

        return activeShipments.stream()
                .map(s -> buildPrediction(s, company.getId(), settings, now))
                .sorted(Comparator
                        .comparingInt((EtaPredictionDto dto) -> riskPriority(dto.getRiskLevel())).reversed()
                        .thenComparing(EtaPredictionDto::getPredictedDelayMinutes,
                                Comparator.nullsLast(Comparator.reverseOrder()))
                        .thenComparing(EtaPredictionDto::getShipmentId))
                .toList();
    }

    private EtaPredictionDto buildPrediction(
            Shipment shipment,
            Long companyId,
            CompanySettings settings,
            LocalDateTime now
    ) {
        Driver driver = shipment.getDriver();

        // 1. Başlanğıc nöqtəsi: sürücünün canlı GPS koordinatı varsa o, yoxdursa yükün origin koordinatı, o da yoxdursa şirkət anbarı
        boolean hasDriverGps = driver != null
                && driver.getCurrentLatitude() != null
                && driver.getCurrentLongitude() != null;
        boolean hasOriginCoords = shipment.getOriginLatitude() != null
                && shipment.getOriginLongitude() != null;

        String startPointSource;
        double startLat;
        double startLon;
        if (hasDriverGps) {
            startPointSource = "DRIVER_GPS";
            startLat = driver.getCurrentLatitude();
            startLon = driver.getCurrentLongitude();
        } else if (hasOriginCoords) {
            startPointSource = "ORIGIN_PICKUP";
            startLat = shipment.getOriginLatitude();
            startLon = shipment.getOriginLongitude();
        } else {
            startPointSource = "WAREHOUSE";
            startLat = settings.getWarehouseLatitude();
            startLon = settings.getWarehouseLongitude();
        }

        // 2. Qalan yol məsafəsi: Haversine × roadFactor
        double roadFactor = settings.getRoadFactor() != null ? settings.getRoadFactor().doubleValue() : 1.30;
        double remainingDistanceKm;
        if (shipment.getLatitude() != null && shipment.getLongitude() != null) {
            double airKm = DistanceCalculatorUtil.calculateDistance(
                    startLat, startLon, shipment.getLatitude(), shipment.getLongitude()
            );
            remainingDistanceKm = round2(airKm * roadFactor);
        } else {
            remainingDistanceKm = shipment.getDistanceKm() != null ? round2(shipment.getDistanceKm()) : 0.0;
        }

        // 3. Effektiv sürət: canlı sürət >= 15 km/saatdırsa ondan (max 90 km/saat), əks halda 60 km/saat
        double effectiveSpeedKmh = DEFAULT_TRUCK_SPEED_KMH;
        if (driver != null && driver.getCurrentSpeedKmh() != null && driver.getCurrentSpeedKmh() >= MIN_LIVE_SPEED_KMH) {
            effectiveSpeedKmh = round2(Math.min(MAX_LIVE_SPEED_KMH, driver.getCurrentSpeedKmh()));
        }

        long estimatedDrivingMinutes = remainingDistanceKm > 0.0
                ? (long) Math.ceil((remainingDistanceKm / effectiveSpeedKmh) * 60.0)
                : 0L;

        // 4. AETR Taxoqraf inteqrasiyası
        long remainingContinuous = TachographService.MAX_CONTINUOUS_DRIVING_MINUTES;
        long remainingDaily = TachographService.MAX_DAILY_DRIVING_MINUTES;
        if (driver != null) {
            TachographStatusDto aetr = tachographService.evaluateDriverAetrStatus(driver, companyId);
            remainingContinuous = aetr.getRemainingContinuousMinutes();
            remainingDaily = aetr.getRemainingDailyMinutes();
        }

        int mandatoryBreakCount = 0;
        long mandatoryBreakMinutes = 0L;
        if (estimatedDrivingMinutes > remainingContinuous) {
            long drivingBeyondContinuous = estimatedDrivingMinutes - remainingContinuous;
            mandatoryBreakCount = 1 + (int) ((drivingBeyondContinuous - 1) / TachographService.MAX_CONTINUOUS_DRIVING_MINUTES);
            mandatoryBreakMinutes = (long) mandatoryBreakCount * TachographService.REQUIRED_BREAK_MINUTES;
        }

        boolean requiresDailyRest = estimatedDrivingMinutes > remainingDaily;

        // 5. Təxmini çatma vaxtı
        long totalEstimatedMinutes = estimatedDrivingMinutes + mandatoryBreakMinutes;
        LocalDateTime predictedArrivalAt = now.plusMinutes(totalEstimatedMinutes);

        // 6. Son çatdırılma vaxtı (deadline) ilə müqayisə
        LocalDateTime deadlineAt = shipmentService.resolveDeliveryDeadline(shipment);
        DelayRiskLevel riskLevel;
        Long predictedDelayMinutes;

        if (deadlineAt == null) {
            riskLevel = DelayRiskLevel.NO_DEADLINE;
            predictedDelayMinutes = null;
        } else if (predictedArrivalAt.isAfter(deadlineAt)) {
            long lateMinutes = Math.max(1L, Duration.between(deadlineAt, predictedArrivalAt).toMinutes());
            riskLevel = DelayRiskLevel.WILL_BE_LATE;
            predictedDelayMinutes = lateMinutes;
        } else {
            long bufferMinutes = Duration.between(predictedArrivalAt, deadlineAt).toMinutes();
            predictedDelayMinutes = -bufferMinutes;
            riskLevel = (bufferMinutes < AT_RISK_BUFFER_MINUTES)
                    ? DelayRiskLevel.AT_RISK
                    : DelayRiskLevel.ON_TRACK;
        }

        String explanation = buildExplanation(
                remainingDistanceKm,
                estimatedDrivingMinutes,
                mandatoryBreakMinutes,
                requiresDailyRest,
                riskLevel,
                predictedDelayMinutes
        );

        return EtaPredictionDto.builder()
                .shipmentId(shipment.getId())
                .trackingNumber(shipment.getTrackingNumber())
                .origin(shipment.getOrigin())
                .destination(shipment.getDestination())
                .status(shipment.getStatus() != null ? shipment.getStatus().name() : null)
                .statusDisplayName(shipment.getStatus() != null ? shipment.getStatus().getDisplayName() : null)
                .driverId(driver != null ? driver.getId() : null)
                .driverFullName(driver != null ? driver.getFirstName() + " " + driver.getLastName() : null)
                .driverVehiclePlate(driver != null ? driver.getVehiclePlate() : null)
                .startPointSource(startPointSource)
                .startLatitude(startLat)
                .startLongitude(startLon)
                .destinationLatitude(shipment.getLatitude())
                .destinationLongitude(shipment.getLongitude())
                .remainingDistanceKm(remainingDistanceKm)
                .effectiveSpeedKmh(effectiveSpeedKmh)
                .estimatedDrivingMinutes(estimatedDrivingMinutes)
                .remainingContinuousDrivingMinutes(remainingContinuous)
                .remainingDailyDrivingMinutes(remainingDaily)
                .mandatoryBreakCount(mandatoryBreakCount)
                .mandatoryBreakMinutes(mandatoryBreakMinutes)
                .requiresDailyRest(requiresDailyRest)
                .totalEstimatedMinutes(totalEstimatedMinutes)
                .calculatedAt(now)
                .predictedArrivalAt(predictedArrivalAt)
                .deadlineAt(deadlineAt)
                .predictedDelayMinutes(predictedDelayMinutes)
                .riskLevel(riskLevel)
                .riskLevelDisplayName(riskLevel.getDisplayName())
                .explanation(explanation)
                .build();
    }

    private String buildExplanation(
            double remainingDistanceKm,
            long drivingMinutes,
            long mandatoryBreakMinutes,
            boolean requiresDailyRest,
            DelayRiskLevel riskLevel,
            Long predictedDelayMinutes
    ) {
        StringBuilder sb = new StringBuilder();
        sb.append("Qalan məsafə ")
                .append(remainingDistanceKm)
                .append(" km (~")
                .append(drivingMinutes)
                .append(" dəq)");

        if (mandatoryBreakMinutes > 0) {
            sb.append(" + ").append(mandatoryBreakMinutes).append(" dəq məcburi AETR fasiləsi");
        }
        if (requiresDailyRest) {
            sb.append(" (gündəlik AETR sürüş limiti aşılır)");
        }
        sb.append(". ");

        switch (riskLevel) {
            case WILL_BE_LATE -> sb.append("Təxmini çatma son vaxtdan ")
                    .append(predictedDelayMinutes)
                    .append(" dəq gecikəcək.");
            case AT_RISK -> sb.append("Son vaxta yalnız ")
                    .append(Math.abs(predictedDelayMinutes != null ? predictedDelayMinutes : 0L))
                    .append(" dəq bufer qalır — gecikmə riski yüksəkdir.");
            case ON_TRACK -> sb.append("Vaxtında çatacaq (")
                    .append(Math.abs(predictedDelayMinutes != null ? predictedDelayMinutes : 0L))
                    .append(" dəq ehtiyat vaxt).");
            case NO_DEADLINE -> sb.append("Son çatdırılma vaxtı təyin edilməyib.");
        }
        return sb.toString();
    }

    private int riskPriority(DelayRiskLevel level) {
        if (level == null) return 0;
        return switch (level) {
            case WILL_BE_LATE -> 3;
            case AT_RISK -> 2;
            case ON_TRACK -> 1;
            case NO_DEADLINE -> 0;
        };
    }

    private double round2(double value) {
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }
}
