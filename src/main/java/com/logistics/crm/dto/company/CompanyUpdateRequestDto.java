package com.logistics.crm.dto.company;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class CompanyUpdateRequestDto {

    @NotBlank(message = "Şirkət adı boş ola bilməz!")
    private String name;

    private String address;

    @Email(message = "Düzgün əlaqə emaili daxil edin!")
    private String contactEmail;

    private String contactPhone;
}
