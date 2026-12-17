package com.logistics.crm.dto.dispatch;

import com.logistics.crm.enums.DelayRiskLevel;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Proaktiv canlı ETA və AETR əsaslı gecikmə riski proqnozu")
public class EtaPredictionDto {
    private Long shipmentId;
    private String trackingNumber;
    private String origin;
    private String destination;
    private String status;
    private String statusDisplayName;

    private Long driverId;
    private String driverFullName;
    private String driverVehiclePlate;

    private String startPointSource;
    private Double startLatitude;
    private Double startLongitude;
    private Double destinationLatitude;
    private Double destinationLongitude;

    private Double remainingDistanceKm;
    private Double effectiveSpeedKmh;
    private long estimatedDrivingMinutes;

    private Long remainingContinuousDrivingMinutes;
    private Long remainingDailyDrivingMinutes;
    private int mandatoryBreakCount;
    private long mandatoryBreakMinutes;
    private boolean requiresDailyRest;
    private long totalEstimatedMinutes;

    private LocalDateTime calculatedAt;
    private LocalDateTime predictedArrivalAt;
    private LocalDateTime deadlineAt;
    private Long predictedDelayMinutes;

    private DelayRiskLevel riskLevel;
    private String riskLevelDisplayName;
    private String explanation;
}
