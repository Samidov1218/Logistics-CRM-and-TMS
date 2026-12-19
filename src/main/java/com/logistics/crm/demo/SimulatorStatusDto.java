package com.logistics.crm.demo;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SimulatorStatusDto {
    private boolean enabled;
    private Long driverId;
    private SimulatorState state;
    private int currentIndex;
    private int totalPoints;
    private boolean driverResting;
    private Double currentLatitude;
    private Double currentLongitude;
    private Double currentSpeedKmh;
    private LocalDateTime lastLocationUpdatedAt;
    private List<Long> awaitingDeliveryShipmentIds;
    private String pausedAtStopLabel;
}
