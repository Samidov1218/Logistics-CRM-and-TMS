package com.logistics.crm.dto.tachograph;

import com.logistics.crm.enums.TachographWarningLevel;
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
@Schema(description = "AETR qaydalarına uyğun sürücünün cari taxoqraf sürüş/istirahət vəziyyəti")
public class TachographStatusDto {
    private Long driverId;
    private String driverFullName;
    private String vehiclePlate;
    private Boolean isResting;
    private String activeSessionType;
    private LocalDateTime activeSessionStartedAt;

    private long continuousDrivingMinutes;
    private long dailyDrivingMinutes;
    private long remainingContinuousMinutes;
    private long remainingDailyMinutes;

    private int maxContinuousDrivingMinutes;
    private int maxDailyDrivingMinutes;
    private int requiredBreakMinutes;

    private TachographWarningLevel warningLevel;
    private String warningLevelDisplayName;
    private String warningMessage;
}
