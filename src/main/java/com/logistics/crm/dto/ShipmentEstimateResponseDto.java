package com.logistics.crm.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Bazaya yazmadan hesablanmış təxmini daşıma qiyməti və detalları")
public class ShipmentEstimateResponseDto {
    private String warehouseName;
    private Double distanceKm;
    private Boolean isInternational;
    private String priority;
    private String priorityDisplayName;
    private BigDecimal appliedTariffPerKm;
    private BigDecimal freightCost;
    private BigDecimal fuelSurcharge;
    private BigDecimal internationalFee;
    private BigDecimal totalCost;
    private String currency;
}
