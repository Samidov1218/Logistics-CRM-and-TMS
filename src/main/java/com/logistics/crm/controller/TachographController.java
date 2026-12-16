package com.logistics.crm.controller;

import com.logistics.crm.dto.tachograph.TachographStatusDto;
import com.logistics.crm.service.TachographService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@Tag(name = "Taxoqraf (AETR)", description = "Sürücülərin sürüş/istirahət sessiyaları və AETR limit nəzarəti")
@RestController
@RequestMapping("/api/tachograph")
@RequiredArgsConstructor
public class TachographController {

    private final TachographService tachographService;

    @GetMapping("/drivers/{id}/status")
    @Operation(summary = "Sürücünün AETR üzrə fasiləsiz/gündəlik sürüş saatlarını, qalan limitini və xəbərdarlıq səviyyəsini qaytarır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<TachographStatusDto> getDriverStatus(@PathVariable Long id) {
        return ResponseEntity.ok(tachographService.getDriverStatus(id));
    }

    @GetMapping("/my/status")
    @Operation(summary = "Daxil olmuş sürücünün öz AETR taxoqraf statusunu qaytarır")
    @PreAuthorize("hasRole('DRIVER')")
    public ResponseEntity<TachographStatusDto> getMyStatus() {
        return ResponseEntity.ok(tachographService.getMyStatus());
    }

    @PutMapping("/drivers/{id}/start-rest")
    @Operation(summary = "Sürücünü istirahət rejiminə salır (Taxoqraf)")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<String> startRest(@PathVariable Long id) {
        return ResponseEntity.ok(tachographService.startRest(id));
    }

    @PutMapping("/drivers/{id}/end-rest")
    @Operation(summary = "Sürücünün istirahətini bitirir və hərəkəti bərpa edir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<String> endRest(@PathVariable Long id) {
        return ResponseEntity.ok(tachographService.endRest(id));
    }

    @PutMapping("/my/start-rest")
    @Operation(summary = "Sürücünün özünü istirahət rejiminə salması (Taxoqraf)")
    @PreAuthorize("hasRole('DRIVER')")
    public ResponseEntity<String> startMyRest() {
        return ResponseEntity.ok(tachographService.startMyRest());
    }

    @PutMapping("/my/end-rest")
    @Operation(summary = "Sürücünün öz istirahətini bitirməsi və hərəkəti bərpa etməsi")
    @PreAuthorize("hasRole('DRIVER')")
    public ResponseEntity<String> endMyRest() {
        return ResponseEntity.ok(tachographService.endMyRest());
    }
}