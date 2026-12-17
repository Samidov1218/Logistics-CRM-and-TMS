package com.logistics.crm.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Yükün daxili maya dəyəri xərclərini (Profitability / Margin) yeniləmək üçün sorğu")
public class ShipmentFinancialsRequestDto {

    @DecimalMin(value = "0.00", message = "Daşıyıcı / sürücü xərci mənfi ola bilməz!")
    @Schema(description = "Kənar daşıyıcı / sürücü xərci", example = "800.00")
    private BigDecimal carrierCost;

    @DecimalMin(value = "0.00", message = "Faktiki yanacaq xərci mənfi ola bilməz!")
    @Schema(description = "Faktiki yanacaq xərci", example = "180.50")
    private BigDecimal actualFuelCost;

    @DecimalMin(value = "0.00", message = "Yol / bərə / gömrük xərci mənfi ola bilməz!")
    @Schema(description = "Yol, bərə, gömrük agentliyi və digər xərclər", example = "95.00")
    private BigDecimal tollAndOtherCost;
}
