package com.logistics.crm.dto;

import com.logistics.crm.dto.meta.EnumMetadataResponseDto;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.Data;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;

@Data
@Schema(description = "Sistemdən qayıdan kargo məlumatları")
public class ShipmentResponseDto {

    @Schema(description = "Daşıma haqqı", example = "2500.00")
    private BigDecimal freightCost;

    @Schema(description = "Valyuta", example = "EUR")
    private String currency;

    @Schema(description = "Yanacaq əlavəsi", example = "150.00")
    private BigDecimal fuelSurcharge;

    @Schema(description = "Sabit beynəlxalq / gömrük rüsumu", example = "50.00")
    private BigDecimal internationalFee;

    @Schema(description = "Yekun məbləğ (freightCost + fuelSurcharge + internationalFee)", example = "2700.00")
    private BigDecimal totalCost;

    @Schema(description = "Beynəlxalq daşımadır (true) yoxsa daxili (false)?", example = "false")
    private Boolean isInternational;

    @Schema(description = "Hesablanmış yol məsafəsi (km)", example = "12.5")
    private Double distanceKm;

    @Schema(description = "Sistemin verdiyi unikal ID", example = "1")
    private Long id;

    @Schema(description = "Kargonun mövcud statusu", example = "PENDING")
    private String status;

    @Schema(description = "Statusun Azərbaycan dilində adı", example = "Gözləmədədir")
    private String statusDisplayName;

    @Schema(description = "Cari statusdan qanuni keçid edilə bilən növbəti statuslar")
    private List<EnumMetadataResponseDto.SimpleOption> allowedNextStatuses;

    private String trackingNumber;
    private String origin;
    private String destination;
    private Double weight;
    private DriverDto driver;

    private Double latitude;
    private Double longitude;
    private LocalDateTime scheduledAt;
    private LocalTime timeWindowStart;
    private LocalTime timeWindowEnd;

    private String priority;
    private String priorityDisplayName;

    private String type;
    private String typeDisplayName;

    private Long customerId;
    private String customerCompanyName;
    private String customerFullName;

    // Çatdırılma sübutu (POD) və Gömrük bəyannaməsi
    private LocalDateTime deliveredAt;
    private Boolean isLate;
    private String receiverName;
    private String deliveryNote;
    private String deliveryPhotoUrl;
    private String customsDeclarationNumber;

    // Audit tarixləri
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;
}