package com.logistics.crm.dto;

import lombok.Builder;
import lombok.Data;

import java.math.BigDecimal;
import java.util.Map;

@Data
@Builder
public class DashboardResponseDto {
    private long totalShipments;
    private long pendingShipments;
    private long deliveredShipments;
    private long inTransitShipments;
    private long failedShipments;
    private long lateShipments;
    private double onTimeDeliveryRate;

    private long domesticShipments;
    private long internationalShipments;
    private BigDecimal domesticRevenue;
    private BigDecimal internationalRevenue;

    private long totalCustomers;
    private long totalDrivers;
    private long restingDrivers;

    private double totalDistanceKm;
    private BigDecimal totalRevenue;
    private BigDecimal totalFuelSurcharge;
    private BigDecimal totalInternationalFee;
    private BigDecimal totalDetentionFee;
    private BigDecimal totalInternalCost;
    private BigDecimal totalNetProfit;
    private BigDecimal averageMarginPercent;
    private long lossMakingShipments;
    private String currency;

    private Map<String, Long> statusCounts;
}