package com.logistics.crm.demo;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

public record CoordinatePoint(
        @NotNull(message = "Enlik (lat) mütləqdir")
        @DecimalMin(value = "-90.0", message = "Enlik -90 ilə 90 arasında olmalıdır")
        @DecimalMax(value = "90.0", message = "Enlik -90 ilə 90 arasında olmalıdır")
        Double lat,

        @NotNull(message = "Uzunluq (lng) mütləqdir")
        @DecimalMin(value = "-180.0", message = "Uzunluq -180 ilə 180 arasında olmalıdır")
        @DecimalMax(value = "180.0", message = "Uzunluq -180 ilə 180 arasında olmalıdır")
        Double lng
) {
}
