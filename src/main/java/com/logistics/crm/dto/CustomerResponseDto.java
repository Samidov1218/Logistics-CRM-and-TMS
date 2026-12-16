package com.logistics.crm.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CustomerResponseDto {
    private Long id;
    private String companyName;
    private String fullName;
    private String phone;
    private String email;
    private String address;
    private Long portalUserId;
}
