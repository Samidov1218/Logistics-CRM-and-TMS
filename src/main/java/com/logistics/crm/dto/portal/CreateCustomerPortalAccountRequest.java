package com.logistics.crm.dto.portal;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
@Schema(description = "Müştəri üçün portal giriş hesabı (ROLE_CUSTOMER) yaratmaq sorğusu")
public class CreateCustomerPortalAccountRequest {

    @Email(message = "Düzgün email ünvanı daxil edin!")
    @Schema(description = "Portal giriş emaili (boş buraxılarsa müştərinin əsas emaili istifadə olunur)", example = "portal@musteri.az")
    private String email;

    @NotBlank(message = "Şifrə boş ola bilməz!")
    @Size(min = 6, message = "Şifrə ən azı 6 simvol olmalıdır!")
    @Schema(example = "musteri123")
    private String password;
}
