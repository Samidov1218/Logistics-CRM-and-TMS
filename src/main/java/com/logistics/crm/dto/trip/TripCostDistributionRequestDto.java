package com.logistics.crm.dto.trip;

import com.logistics.crm.enums.CostAllocationMethod;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Reys xərclərini yüklər arasında bölüşdürmək üçün opsional üsul seçimi")
public class TripCostDistributionRequestDto {
    private CostAllocationMethod allocationMethod;
}
