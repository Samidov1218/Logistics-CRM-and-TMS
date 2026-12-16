package com.logistics.crm.dto.user;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class UpdateStaffStatusRequest {

    @NotNull(message = "Aktivlik statusu qeyd olunmalıdır!")
    private Boolean active;
}
