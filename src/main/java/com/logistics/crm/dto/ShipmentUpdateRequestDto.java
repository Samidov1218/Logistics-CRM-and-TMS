package com.logistics.crm.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Mövcud (PENDING/SCHEDULED) kargonun məlumatlarını yeniləmək üçün sorğu")
public class ShipmentUpdateRequestDto {

    @Schema(description = "Beynəlxalq daşımadır (true) yoxsa daxili (false)?", example = "false")
    private Boolean isInternational;

    @NotBlank(message = "Göndərmə nöqtəsi boş ola bilməz!")
    @Schema(example = "Bakı, Nərimanov")
    private String origin;

    @NotBlank(message = "Təyinat nöqtəsi boş ola bilməz!")
    @Schema(example = "Gəncə, Mərkəz")
    private String destination;

    @NotNull(message = "Çəki qeyd olunmalıdır!")
    @Positive(message = "Çəki sıfırdan böyük olmalıdır!")
    @Schema(example = "18.5")
    private Double weight;

    @Schema(description = "Çıxış/yükləmə nöqtəsinin enliyi (opsional)", example = "41.9028")
    private Double originLatitude;

    @Schema(description = "Çıxış/yükləmə nöqtəsinin uzunluğu (opsional)", example = "12.4964")
    private Double originLongitude;

    @Schema(example = "40.6828")
    private Double latitude;

    @Schema(example = "46.3606")
    private Double longitude;

    @Schema(example = "2026-12-20T18:00:00")
    private java.time.LocalDateTime scheduledAt;

    @Schema(example = "10:00:00", type = "string")
    private LocalTime timeWindowStart;

    @Schema(example = "15:00:00", type = "string")
    private LocalTime timeWindowEnd;

    @Schema(description = "Prioritet (LOW, NORMAL, HIGH, URGENT)", example = "HIGH")
    private String priority;

    @Schema(description = "Sifarişin növü (DELIVERY, PICKUP, TASK)", example = "DELIVERY")
    private String type;

    @Schema(description = "Beynəlxalq yüklər üçün CMR / Gömrük bəyannaməsi nömrəsi", example = "CMR-2026-00451")
    private String customsDeclarationNumber;

    @PositiveOrZero(message = "Həcm (m³) mənfi ola bilməz!")
    private Double volumeM3;

    @PositiveOrZero(message = "Palet sayı mənfi ola bilməz!")
    private Integer palletCount;

    private Boolean requiresRefrigeration;
    private Boolean isHazmat;
    private Boolean isFoodGrade;
}
