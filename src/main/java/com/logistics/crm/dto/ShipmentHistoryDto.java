package com.logistics.crm.dto;


import com.logistics.crm.enums.ShipmentStatus;
import lombok.Builder;
import lombok.Data;

import java.time.LocalDateTime;
@Data
@Builder
public class ShipmentHistoryDto {
    private Long id;
    private ShipmentStatus status;
    private String description;
    private LocalDateTime timestamp;
}
