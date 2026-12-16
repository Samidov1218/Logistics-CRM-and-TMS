package com.logistics.crm.dto.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class AuthenticationRequest {

    @Email(message = "Düzgün email ünvanı daxil edin!")
    @NotBlank(message = "Email boş ola bilməz!")
    private String email;

    @NotBlank(message = "Şifrə boş ola bilməz!")
    private String password;
}