package com.logistics.crm.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;
import io.swagger.v3.oas.annotations.media.Schema;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Yeni kargo qeydiyyatı üçün tələb olunan məlumatlar")
public class ShipmentRequestDto {

    @Schema(description = "İzləmə nömrəsi", example = "TRK-OPT-001")
    private String trackingNumber;

    @Schema(description = "Beynəlxalq daşımadır (true) yoxsa daxili (false)?", example = "false")
    private Boolean isInternational;

    @NotBlank(message = "Göndərmə nöqtəsi boş ola bilməz!")
    @Schema(description = "Təhvil alınacaq ünvan", example = "Bakı, Nərimanov")
    private String origin;

    @NotBlank(message = "Təyinat nöqtəsi boş ola bilməz!")
    @Schema(description = "Çatdırılacaq ünvan", example = "Bakı, Gənclik")
    private String destination;

    @NotNull(message = "Çəki qeyd olunmalıdır!")
    @Positive(message = "Çəki sıfırdan böyük olmalıdır!")
    @Schema(description = "Kargonun çəkisi", example = "12.5")
    private Double weight;

    @NotNull(message = "Müştəri ID-si qeyd olunmalıdır!")
    @Schema(description = "Müştərinin unikal ID-si", example = "1")
    private Long customerId;


    @Schema(description = "Çıxış/yükləmə nöqtəsinin enliyi (opsional — boşdursa şirkət anbarı götürülür)", example = "41.9028")
    private Double originLatitude;

    @Schema(description = "Çıxış/yükləmə nöqtəsinin uzunluğu (opsional — boşdursa şirkət anbarı götürülür)", example = "12.4964")
    private Double originLongitude;

    @Schema(description = "Xəritədə enlem (latitude)", example = "40.409264")
    private Double latitude;

    @Schema(description = "Xəritədə boylam (longitude)", example = "49.867092")
    private Double longitude;

    @Schema(description = "Planlaşdırılmış çatdırılma tarixi və saatı (çoxgünlük/beynəlxalq gecikmə nəzarəti üçün)", example = "2026-12-20T18:00:00")
    private java.time.LocalDateTime scheduledAt;

    @Schema(description = "Çatdırılma aralığının başlanğıcı", example = "14:00:00", type = "string")
    private java.time.LocalTime timeWindowStart;

    @Schema(description = "Çatdırılma aralığının sonu", example = "16:00:00", type = "string")
    private java.time.LocalTime timeWindowEnd;

    @Schema(description = "Öncelik dərəcəsi", example = "High")
    private String priority;

    @Schema(description = "Sifarişin növü", example = "DELIVERY")
    private String type;

    @Schema(description = "Beynəlxalq yüklər üçün CMR / Gömrük bəyannaməsi nömrəsi", example = "CMR-2026-00451")
    private String customsDeclarationNumber;

    @PositiveOrZero(message = "Həcm (m³) mənfi ola bilməz!")
    @Schema(description = "Yükün həcmi (m³)", example = "12.5")
    private Double volumeM3;

    @PositiveOrZero(message = "Palet sayı mənfi ola bilməz!")
    @Schema(description = "Avropalet sayı", example = "6")
    private Integer palletCount;

    @Schema(description = "Soyuduculu kuzov (Reefer) tələb olunur?", example = "false")
    private Boolean requiresRefrigeration;

    @Schema(description = "Təhlükəli yükdür (ADR)?", example = "false")
    private Boolean isHazmat;

    @Schema(description = "Qida məhsuludur (ADR ilə birlikdə daşına bilməz)?", example = "false")
    private Boolean isFoodGrade;

    public ShipmentRequestDto(
            String trackingNumber,
            Boolean isInternational,
            String origin,
            String destination,
            Double weight,
            Long customerId,
            Double latitude,
            Double longitude,
            java.time.LocalDateTime scheduledAt,
            java.time.LocalTime timeWindowStart,
            java.time.LocalTime timeWindowEnd,
            String priority,
            String type,
            String customsDeclarationNumber
    ) {
        this(trackingNumber, isInternational, origin, destination, weight, customerId,
                null, null, latitude, longitude, scheduledAt, timeWindowStart, timeWindowEnd,
                priority, type, customsDeclarationNumber, null, null, false, false, false);
    }
}