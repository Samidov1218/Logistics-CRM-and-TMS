package com.logistics.crm.dto.user;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.logistics.crm.enums.Role;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.time.LocalTime;

@Data
public class CreateStaffRequest {

    @Email(message = "Düzgün email ünvanı daxil edin!")
    @NotBlank(message = "Email boş ola bilməz!")
    @Schema(example = "surucu1@sirket.az")
    private String email;

    @NotBlank(message = "Şifrə boş ola bilməz!")
    @Size(min = 6, message = "Şifrə ən azı 6 simvol olmalıdır!")
    @Schema(example = "123456")
    private String password;

    @NotNull(message = "Rol qeyd olunmalıdır! (ADMIN, DISPATCHER, DRIVER)")
    @Schema(example = "DISPATCHER")
    private Role role;

    // Opsional sürücü profili məlumatları (role=DRIVER olduqda avtomatik Driver profili yaratmaq üçün)
    @Schema(description = "Sürücünün adı (opsional, DRIVER rolu üçün)", example = "Ramil")
    private String firstName;

    @Schema(description = "Sürücünün soyadı (opsional, DRIVER rolu üçün)", example = "Səmidov")
    private String lastName;

    @Schema(description = "Sürücünün telefonu (opsional, DRIVER rolu üçün)", example = "0502649112")
    private String phone;

    @Schema(description = "Avtomobil qeydiyyat nişanı (opsional, DRIVER rolu üçün)", example = "99-FZ-190")
    private String vehiclePlate;

    @Positive(message = "Maksimum tutum sıfırdan böyük olmalıdır!")
    @Schema(description = "Avtomobilin maksimum tutumu kq (opsional)", example = "1500.0")
    private Double maxCapacity;

    @JsonFormat(pattern = "HH:mm:ss")
    @Schema(description = "Növbə başlanğıcı (opsional)", example = "09:00:00", type = "string")
    private LocalTime shiftStart;

    @JsonFormat(pattern = "HH:mm:ss")
    @Schema(description = "Növbə sonu (opsional)", example = "18:00:00", type = "string")
    private LocalTime shiftEnd;
}