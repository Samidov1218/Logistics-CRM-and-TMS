package com.logistics.crm.dto.quote;

import com.logistics.crm.enums.QuoteStage;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Təklifin satış mərhələsini yeniləmək üçün sorğu")
public class QuoteStageUpdateRequestDto {

    @NotNull(message = "Yeni mərhələ (stage) qeyd olunmalıdır!")
    private QuoteStage stage;

    @Min(value = 0, message = "Qazanma ehtimalı 0-100 aralığında olmalıdır!")
    @Max(value = 100, message = "Qazanma ehtimalı 0-100 aralığında olmalıdır!")
    private Integer winProbability;

    @Size(max = 500)
    private String lostReason;
}
