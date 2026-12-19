package com.logistics.crm.dto.dispatch;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Sürücü üçün optimallaşdırılmış marşrut ardıcıllığı və xəritə nöqtələri")
public class OptimizedRouteResponseDto {

    private Long driverId;
    private String driverFullName;
    private String vehiclePlate;
    private boolean resting;
    private WarehousePointDto startWarehouse;
    private String startPointName;
    private Double startLatitude;
    private Double startLongitude;
    private String startSource;
    private BigDecimal roadFactor;
    private int totalStops;
    private double totalRouteDistanceKm;
    private int estimatedTotalMinutes;
    private List<RouteStopDto> stops;
    private List<UnroutableShipmentDto> unroutableShipments;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class WarehousePointDto {
        private String name;
        private Double latitude;
        private Double longitude;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class RouteStopDto {
        private int stopOrder;
        private String stopType;
        private Long shipmentId;
        private String trackingNumber;
        private String status;
        private String statusDisplayName;
        private String priority;
        private String priorityDisplayName;
        private String destination;
        private String customerCompanyName;
        private Double weight;
        private Double latitude;
        private Double longitude;
        private LocalTime timeWindowStart;
        private LocalTime timeWindowEnd;
        private double legDistanceKm;
        private double cumulativeDistanceKm;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class UnroutableShipmentDto {
        private Long shipmentId;
        private String trackingNumber;
        private String destination;
        private String priority;
        private String status;
        private String reason;
    }
}
