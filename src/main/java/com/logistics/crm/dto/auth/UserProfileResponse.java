package com.logistics.crm.dto.auth;

import com.logistics.crm.enums.Role;
import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class UserProfileResponse {
    private Long id;
    private String email;
    private Role role;
    private Long companyId;
    private String companyName;
    private Long driverId;
    private Long customerId;
}
