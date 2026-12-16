package com.logistics.crm.dto.user;

import com.logistics.crm.enums.Role;
import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class StaffResponseDto {
    private Long id;
    private String email;
    private Role role;
    private String roleDisplayName;
    private String companyName;
    private Long driverId;
    private boolean active;
}