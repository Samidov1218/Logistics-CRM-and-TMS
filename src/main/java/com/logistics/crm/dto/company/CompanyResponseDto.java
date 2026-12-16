package com.logistics.crm.dto.company;

import lombok.Builder;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@Builder
public class CompanyResponseDto {
    private Long id;
    private String name;
    private String taxNumber;
    private String address;
    private String contactEmail;
    private String contactPhone;
    private boolean isActive;
    private LocalDateTime createdAt;
}
