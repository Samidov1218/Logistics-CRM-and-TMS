package com.logistics.crm.dto.portal;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Müştərinin öz portalından yeni yük sifarişi yaratması üçün sorğu")
public class CustomerOrderRequestDto {

    @Schema(description = "Beynəlxalq daşımadır (true) yoxsa daxili (false)?", example = "false")
    private Boolean isInternational;

    @NotBlank(message = "Göndərmə nöqtəsi boş ola bilməz!")
    @Schema(example = "Bakı, Yasamal")
    private String origin;

    @NotBlank(message = "Təyinat nöqtəsi boş ola bilməz!")
    @Schema(example = "Sumqayıt, Mərkəz")
    private String destination;

    @NotNull(message = "Çəki qeyd olunmalıdır!")
    @Positive(message = "Çəki sıfırdan böyük olmalıdır!")
    @Schema(example = "15.0")
    private Double weight;

    @Schema(example = "40.5897")
    private Double latitude;

    @Schema(example = "49.6686")
    private Double longitude;

    @Schema(example = "10:00:00", type = "string")
    private LocalTime timeWindowStart;

    @Schema(example = "17:00:00", type = "string")
    private LocalTime timeWindowEnd;

    @Schema(description = "Prioritet (LOW, NORMAL, HIGH, URGENT)", example = "NORMAL")
    private String priority;

    @Schema(description = "Sifarişin növü (DELIVERY, PICKUP, TASK)", example = "DELIVERY")
    private String type;

    @Schema(description = "Beynəlxalq yüklər üçün CMR / Gömrük bəyannaməsi nömrəsi", example = "CMR-2026-00999")
    private String customsDeclarationNumber;
}
