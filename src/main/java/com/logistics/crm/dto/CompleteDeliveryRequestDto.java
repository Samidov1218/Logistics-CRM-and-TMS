package com.logistics.crm.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Çatdırılmanı tamamlamaq üçün çatdırılma sübutu (POD) məlumatları (opsional)")
public class CompleteDeliveryRequestDto {

    @Schema(description = "Yükü təhvil alan şəxsin tam adı", example = "Rəşad Məmmədov")
    private String receiverName;

    @Schema(description = "Çatdırılma qeydi", example = "Anbarın 2-ci qapısında sağlam təhvil verildi")
    private String deliveryNote;

    @Schema(description = "Çatdırılma fotosunun və ya imzanın URL linki", example = "https://cdn.example.az/pod/trk-123.jpg")
    private String deliveryPhotoUrl;
}
