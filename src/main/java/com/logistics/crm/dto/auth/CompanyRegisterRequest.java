package com.logistics.crm.dto.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class CompanyRegisterRequest {

    @NotBlank(message = "Şirkət adı boş ola bilməz!")
    private String companyName;

    @NotBlank(message = "VÖEN boş ola bilməz!")
    private String taxNumber;

    private String address;
    private String contactPhone;

    @Email(message = "Düzgün email ünvanı daxil edin!")
    @NotBlank(message = "Admin emaili boş ola bilməz!")
    private String adminEmail;

    @NotBlank(message = "Şifrə boş ola bilməz!")
    @Size(min = 6, message = "Şifrə ən azı 6 simvol olmalıdır!")
    private String adminPassword;
}