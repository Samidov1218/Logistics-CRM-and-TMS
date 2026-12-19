package com.logistics.crm.demo;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Positive;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SimulatorStartRequestDto {

    @NotEmpty(message = "Simulyasiya üçün ən azı bir koordinat nöqtəsi göndərilməlidir")
    private List<@Valid CoordinatePoint> points;

    /**
     * Opsional: aralıq dayanacaq koordinatları (demo zamanı hər dayanacaqda qısa 2 tick boşaltma/yükləmə pauzası üçün).
     */
    private List<@Valid CoordinatePoint> stopPoints;

    @Positive(message = "Sürət müsbət ədəd olmalıdır")
    private Double speedKmh;
}
