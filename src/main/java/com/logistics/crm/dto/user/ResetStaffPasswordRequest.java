package com.logistics.crm.dto.user;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class ResetStaffPasswordRequest {

    @NotBlank(message = "Yeni şifrə boş ola bilməz!")
    @Size(min = 6, message = "Yeni şifrə ən azı 6 simvol olmalıdır!")
    private String newPassword;
}
