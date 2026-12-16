package com.logistics.crm.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Müştəri yaratmaq və ya yeniləmək üçün sorğu məlumatları")
public class CustomerRequestDto {

    @NotBlank(message = "Şirkət adı boş ola bilməz!")
    @Schema(example = "AzərLogistika MMC")
    private String companyName;

    @NotBlank(message = "Tam ad boş ola bilməz!")
    @Schema(example = "Nihad Səmidov")
    private String fullName;

    @Schema(example = "+994501234567")
    private String phone;

    @Email(message = "Düzgün e-poçt ünvanı daxil edin!")
    @NotBlank(message = "E-poçt boş ola bilməz!")
    @Schema(example = "info@azerlogistika.az")
    private String email;

    @Schema(example = "Bakı, Nərimanov rayonu")
    private String address;
}
