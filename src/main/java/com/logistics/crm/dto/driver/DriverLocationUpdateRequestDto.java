package com.logistics.crm.dto.driver;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Sürücünün canlı GPS konum yeniləmə sorğusu")
public class DriverLocationUpdateRequestDto {

    @NotNull(message = "Enlik (latitude) boş ola bilməz!")
    @DecimalMin(value = "-90.0", message = "Latitude -90 ilə 90 arasında olmalıdır!")
    @DecimalMax(value = "90.0", message = "Latitude -90 ilə 90 arasında olmalıdır!")
    @Schema(example = "40.409264")
    private Double latitude;

    @NotNull(message = "Uzunluq (longitude) boş ola bilməz!")
    @DecimalMin(value = "-180.0", message = "Longitude -180 ilə 180 arasında olmalıdır!")
    @DecimalMax(value = "180.0", message = "Longitude -180 ilə 180 arasında olmalıdır!")
    @Schema(example = "49.867092")
    private Double longitude;

    @DecimalMin(value = "0.0", message = "Sürət (speedKmh) mənfi ola bilməz!")
    @Schema(description = "Cari sürət (km/saat, opsional)", example = "52.5")
    private Double speedKmh;
}
