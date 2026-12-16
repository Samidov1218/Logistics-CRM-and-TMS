package com.logistics.crm.controller;

import com.logistics.crm.dto.user.CreateStaffRequest;
import com.logistics.crm.dto.user.ResetStaffPasswordRequest;
import com.logistics.crm.dto.user.StaffResponseDto;
import com.logistics.crm.dto.user.UpdateStaffRoleRequest;
import com.logistics.crm.dto.user.UpdateStaffStatusRequest;
import com.logistics.crm.service.StaffService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "Şirkət İşçiləri (Staff)", description = "Adminin öz şirkətinə dispetçer və sürücü hesabları əlavə etməsi və idarə etməsi")
@RestController
@RequestMapping("/api/staff")
@RequiredArgsConstructor
@PreAuthorize("hasRole('ADMIN')")
public class StaffController {

    private final StaffService staffService;

    @PostMapping
    @Operation(summary = "Şirkətə yeni işçi (DISPATCHER, DRIVER və ya ADMIN) əlavə edir")
    public ResponseEntity<StaffResponseDto> addStaff(@Valid @RequestBody CreateStaffRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(staffService.addStaff(request));
    }

    @GetMapping
    @Operation(summary = "Yalnız cari şirkətin bütün işçilərini gətirir")
    public ResponseEntity<List<StaffResponseDto>> getCompanyStaff() {
        return ResponseEntity.ok(staffService.getCompanyStaff());
    }

    @PutMapping("/{id}/status")
    @Operation(summary = "İşçinin hesabını aktiv və ya deaktiv edir (deaktiv edildikdə sessiyaları bağlanır)")
    public ResponseEntity<StaffResponseDto> updateStaffStatus(
            @PathVariable Long id,
            @Valid @RequestBody UpdateStaffStatusRequest request
    ) {
        return ResponseEntity.ok(staffService.updateStaffStatus(id, request));
    }

    @PutMapping("/{id}/role")
    @Operation(summary = "İşçinin rolunu yeniləyir")
    public ResponseEntity<StaffResponseDto> updateStaffRole(
            @PathVariable Long id,
            @Valid @RequestBody UpdateStaffRoleRequest request
    ) {
        return ResponseEntity.ok(staffService.updateStaffRole(id, request));
    }

    @PutMapping("/{id}/reset-password")
    @Operation(summary = "Admin tərəfindən işçinin şifrəsini yeniləyir və köhnə sessiyaları bağlayır")
    public ResponseEntity<Void> resetStaffPassword(
            @PathVariable Long id,
            @Valid @RequestBody ResetStaffPasswordRequest request
    ) {
        staffService.resetStaffPassword(id, request);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Cari şirkətdən işçini silir")
    public ResponseEntity<Void> deleteStaff(@PathVariable Long id) {
        staffService.deleteStaff(id);
        return ResponseEntity.noContent().build();
    }
}