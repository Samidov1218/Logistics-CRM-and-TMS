package com.logistics.crm.dto.trip;

import com.logistics.crm.enums.CostAllocationMethod;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Yeni LTL Reys (Freight Order) yaratmaq və ya yeniləmək üçün sorğu")
public class TripRequestDto {

    @Size(max = 255, message = "Reys başlığı maksimum 255 simvol ola bilər!")
    @Schema(example = "Bakı – Tbilisi LTL Reys #1")
    private String title;

    @Size(max = 255, message = "Dəhliz adı maksimum 255 simvol ola bilər!")
    @Schema(example = "Bakı → Gəncə → Tbilisi")
    private String corridorName;

    @Schema(description = "Təyin edilən sürücü ID-si (opsional)")
    private Long driverId;

    @Schema(example = "2026-12-20T09:00:00")
    private LocalDateTime plannedDepartureAt;

    @Schema(description = "Xərc bölüşdürmə üsulu (BY_WEIGHT, BY_VOLUME, EQUAL)")
    private CostAllocationMethod allocationMethod;

    @DecimalMin(value = "0.00", message = "Reys daşıyıcı xərci mənfi ola bilməz!")
    @Schema(example = "900.00")
    private BigDecimal tripCarrierCost;

    @DecimalMin(value = "0.00", message = "Reys yanacaq xərci mənfi ola bilməz!")
    @Schema(example = "250.00")
    private BigDecimal tripFuelCost;

    @DecimalMin(value = "0.00", message = "Reys yol/gömrük xərci mənfi ola bilməz!")
    @Schema(example = "120.00")
    private BigDecimal tripTollAndOtherCost;

    @Size(max = 1000, message = "Qeydlər maksimum 1000 simvol ola bilər!")
    private String notes;
}
