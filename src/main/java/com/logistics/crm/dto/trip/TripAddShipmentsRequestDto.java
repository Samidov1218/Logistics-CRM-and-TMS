package com.logistics.crm.dto.trip;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotEmpty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Reysə (Trip) yükləri konsolidasiya etmək üçün sorğu")
public class TripAddShipmentsRequestDto {

    @NotEmpty(message = "Konsolidasiya üçün ən azı bir yük ID-si seçilməlidir!")
    private List<Long> shipmentIds;
}
