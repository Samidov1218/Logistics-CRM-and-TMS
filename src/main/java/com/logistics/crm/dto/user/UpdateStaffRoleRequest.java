package com.logistics.crm.dto.user;

import com.logistics.crm.enums.Role;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class UpdateStaffRoleRequest {

    @NotNull(message = "Yeni rol qeyd olunmalıdır! (ADMIN, DISPATCHER, DRIVER)")
    private Role role;
}
