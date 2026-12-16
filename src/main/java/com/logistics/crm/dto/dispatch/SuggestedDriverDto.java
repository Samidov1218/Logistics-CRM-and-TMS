package com.logistics.crm.dto.dispatch;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Smart Dispatch: yükə təyinat üçün sürücünün uyğunluq analizi")
public class SuggestedDriverDto {
    private Long driverId;
    private String fullName;
    private String phone;
    private String vehiclePlate;
    private Double maxCapacity;
    private Double activeWeight;
    private Double remainingCapacity;
    private long activeShipmentsCount;
    private Boolean isResting;
    private LocalTime shiftStart;
    private LocalTime shiftEnd;
    private boolean eligible;
    private int score;
    private String aetrWarningLevel;
    private long remainingDailyDrivingMinutes;
    private List<String> ineligibilityReasons;
}
