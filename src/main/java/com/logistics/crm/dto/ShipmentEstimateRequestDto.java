package com.logistics.crm.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Bazaya yazmadan yükün təxmini məsafə və qiymətini hesablamaq üçün sorğu")
public class ShipmentEstimateRequestDto {

    @DecimalMin(value = "-90.0", message = "Çıxış Latitude -90 ilə 90 arasında olmalıdır!")
    @DecimalMax(value = "90.0", message = "Çıxış Latitude -90 ilə 90 arasında olmalıdır!")
    @Schema(example = "41.9028")
    private Double originLatitude;

    @DecimalMin(value = "-180.0", message = "Çıxış Longitude -180 ilə 180 arasında olmalıdır!")
    @DecimalMax(value = "180.0", message = "Çıxış Longitude -180 ilə 180 arasında olmalıdır!")
    @Schema(example = "12.4964")
    private Double originLongitude;

    @DecimalMin(value = "-90.0", message = "Latitude -90 ilə 90 arasında olmalıdır!")
    @DecimalMax(value = "90.0", message = "Latitude -90 ilə 90 arasında olmalıdır!")
    @Schema(example = "40.5897")
    private Double latitude;

    @DecimalMin(value = "-180.0", message = "Longitude -180 ilə 180 arasında olmalıdır!")
    @DecimalMax(value = "180.0", message = "Longitude -180 ilə 180 arasında olmalıdır!")
    @Schema(example = "49.6686")
    private Double longitude;

    @Schema(description = "Beynəlxalq daşımadır (true) yoxsa daxili (false)?", example = "false")
    private Boolean isInternational;

    @Schema(description = "Prioritet (LOW, NORMAL, HIGH, URGENT)", example = "NORMAL")
    private String priority;
}
