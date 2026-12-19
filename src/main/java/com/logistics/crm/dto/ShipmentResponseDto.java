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

    @Schema(description = "Boşdayanma (Demurrage / Detention) haqqı", example = "25.00")
    private BigDecimal detentionFee;

    @Schema(description = "Yekun müştəri gəliri (freightCost + fuelSurcharge + internationalFee + detentionFee)", example = "2725.00")
    private BigDecimal totalCost;

    // SAP TM: Daxili xərclər və xalis mənfəət (Profitability / Margin)
    @Schema(description = "Kənar daşıyıcı / sürücü xərci", example = "1200.00")
    private BigDecimal carrierCost;

    @Schema(description = "Faktiki yanacaq xərci", example = "300.00")
    private BigDecimal actualFuelCost;

    @Schema(description = "Yol, bərə, gömrük agentliyi və digər xərclər", example = "100.00")
    private BigDecimal tollAndOtherCost;

    @Schema(description = "Cəmi daxili xərc (carrierCost + actualFuelCost + tollAndOtherCost)", example = "1600.00")
    private BigDecimal totalInternalCost;

    @Schema(description = "Xalis mənfəət (totalCost - totalInternalCost)", example = "1125.00")
    private BigDecimal netProfit;

    @Schema(description = "Mənfəət marjası (%)", example = "41.28")
    private BigDecimal marginPercent;

    @Schema(description = "Zərərli daşımadır (netProfit < 0)?", example = "false")
    private boolean lossMaking;

    // SAP TM: Boşdayanma taymeri məlumatları
    private LocalDateTime waitingStartedAt;
    private LocalDateTime waitingEndedAt;
    private Integer freeWaitingMinutes;
    private BigDecimal detentionRatePerHour;
    private Long waitingMinutes;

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
    private Double volumeM3;
    private Integer palletCount;
    private Boolean requiresRefrigeration;
    private Boolean isHazmat;
    private Boolean isFoodGrade;
    private Long tripId;
    private String tripNumber;
    private DriverDto driver;

    private Double originLatitude;
    private Double originLongitude;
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

    // Telematika: Təyinata çatma və canlı AETR istirahət nişanı
    private LocalDateTime arrivedAtDestinationAt;
    private boolean driverResting;
    private LocalDateTime driverRestStartedAt;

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