package com.logistics.crm.dto.trip;

import com.logistics.crm.enums.CostAllocationMethod;
import com.logistics.crm.enums.TripStatus;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TripResponseDto {
    private Long id;
    private String tripNumber;
    private String title;
    private String corridorName;

    private TripStatus status;
    private String statusDisplayName;

    private Long driverId;
    private String driverFullName;
    private String driverVehiclePlate;
    private Double driverMaxCapacity;
    private Double driverMaxVolumeM3;
    private Integer driverMaxPalletCount;
    private Boolean driverHasRefrigeration;
    private Boolean driverAdrCertified;

    private LocalDateTime plannedDepartureAt;
    private LocalDateTime startedAt;
    private LocalDateTime completedAt;

    private CostAllocationMethod allocationMethod;
    private String allocationMethodDisplayName;

    private BigDecimal tripCarrierCost;
    private BigDecimal tripFuelCost;
    private BigDecimal tripTollAndOtherCost;
    private BigDecimal totalTripCost;
    private String currency;

    // Konsolidasiya və doluluq xülasəsi
    private int shipmentCount;
    private double totalWeight;
    private double totalVolumeM3;
    private int totalPallets;

    private Double weightUtilizationPercent;
    private Double volumeUtilizationPercent;
    private Double palletUtilizationPercent;

    // Reys mənfəətliliyi
    private BigDecimal totalRevenue;
    private BigDecimal tripNetProfit;
    private BigDecimal tripMarginPercent;
    private boolean lossMaking;

    private String notes;
    private List<TripShipmentItemDto> shipments;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class TripShipmentItemDto {
        private Long id;
        private String trackingNumber;
        private String origin;
        private String destination;
        private String status;
        private String statusDisplayName;
        private Double weight;
        private Double volumeM3;
        private Integer palletCount;
        private Boolean requiresRefrigeration;
        private Boolean isHazmat;
        private Boolean isFoodGrade;
        private BigDecimal totalCost;
        private BigDecimal carrierCost;
        private BigDecimal actualFuelCost;
        private BigDecimal tollAndOtherCost;
        private BigDecimal totalInternalCost;
        private BigDecimal netProfit;
        private BigDecimal marginPercent;
        private boolean lossMaking;
    }
}
