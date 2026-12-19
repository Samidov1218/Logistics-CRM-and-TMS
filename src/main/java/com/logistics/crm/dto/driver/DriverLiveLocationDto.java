package com.logistics.crm.dto.driver;

import com.logistics.crm.enums.DriverLocationStatus;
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
@Schema(description = "Sürücünün canlı GPS konumu, sürəti və bağlantı statusu")
public class DriverLiveLocationDto {
    private Long driverId;
    private String driverFullName;
    private String vehiclePlate;
    private Boolean isResting;
    private boolean resting;
    private Double currentLatitude;
    private Double currentLongitude;
    private Double currentSpeedKmh;
    private LocalDateTime lastLocationUpdatedAt;
    private Long secondsSinceLastUpdate;
    private DriverLocationStatus status;
}
