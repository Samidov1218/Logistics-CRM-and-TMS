package com.logistics.crm.dto;

import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import lombok.*;

import java.time.LocalTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DriverDto {
    private Long id;

    @NotBlank(message = "Ad boş ola bilməz!")
    private String firstName;

    @NotBlank(message = "Soyad boş ola bilməz!")
    private String lastName;

    @NotBlank(message = "Telefon nömrəsi boş ola bilməz!")
    private String phone;

    @Email(message = "Düzgün email ünvanı daxil edin!")
    @NotBlank(message = "Email boş ola bilməz!")
    private String email;

    @NotBlank(message = "Avtomobil nömrəsi boş ola bilməz!")
    private String vehiclePlate;

    @Positive(message = "Maksimum tutum sıfırdan böyük olmalıdır!")
    private Double maxCapacity;

    private Boolean isResting;

    @JsonFormat(pattern = "HH:mm:ss")
    private LocalTime shiftStart;

    @JsonFormat(pattern = "HH:mm:ss")
    private LocalTime shiftEnd;

    private Long userId;
}
