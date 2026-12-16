package com.logistics.crm.controller;

import com.logistics.crm.dto.DriverDto;
import com.logistics.crm.dto.dispatch.OptimizedRouteResponseDto;
import com.logistics.crm.dto.driver.DriverLiveLocationDto;
import com.logistics.crm.dto.driver.DriverLocationUpdateRequestDto;
import com.logistics.crm.service.DispatchOptimizationService;
import com.logistics.crm.service.DriverService;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/drivers")
@RequiredArgsConstructor
public class DriverController {

    private final DriverService driverService;
    private final DispatchOptimizationService dispatchOptimizationService;

    @PostMapping
    @Operation(summary = "Yeni sürücü yaradır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<DriverDto> createDriver(@Valid @RequestBody DriverDto driverDto) {
        return new ResponseEntity<>(driverService.createDriver(driverDto), HttpStatus.CREATED);
    }

    @PutMapping("/{id}")
    @Operation(summary = "Mövcud sürücünün məlumatlarını yeniləyir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<DriverDto> updateDriver(
            @PathVariable Long id,
            @Valid @RequestBody DriverDto driverDto
    ) {
        return ResponseEntity.ok(driverService.updateDriver(id, driverDto));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Sürücünü silir (yalnız bağlı yükü yoxdursa, ADMIN)")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> deleteDriver(@PathVariable Long id) {
        driverService.deleteDriver(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping
    @Operation(summary = "Sürücülərin siyahısını səhifələmə, axtarış və istirahət filtri ilə gətirir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<Page<DriverDto>> getAllDrivers(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) Boolean resting,
            Pageable pageable
    ) {
        return ResponseEntity.ok(driverService.getAllDrivers(search, resting, pageable));
    }

    @GetMapping("/{id}")
    @Operation(summary = "ID-yə əsasən spesifik sürücünü gətirir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<DriverDto> getDriverById(@PathVariable Long id) {
        return ResponseEntity.ok(driverService.getDriverById(id));
    }

    @GetMapping("/{id}/optimized-route")
    @Operation(summary = "Sürücünün aktiv (SCHEDULED/ON_ROUTE) yükləri üçün anbardan başlayaraq optimallaşdırılmış marşrutu qaytarır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<OptimizedRouteResponseDto> getDriverOptimizedRoute(@PathVariable Long id) {
        return ResponseEntity.ok(dispatchOptimizationService.getOptimizedRouteForDriver(id));
    }

    @GetMapping("/my/optimized-route")
    @Operation(summary = "Daxil olmuş sürücünün öz aktiv yükləri üçün optimallaşdırılmış marşrutunu qaytarır")
    @PreAuthorize("hasRole('DRIVER')")
    public ResponseEntity<OptimizedRouteResponseDto> getMyOptimizedRoute() {
        return ResponseEntity.ok(dispatchOptimizationService.getMyOptimizedRoute());
    }

    @PostMapping("/my/location")
    @Operation(summary = "Sürücünün öz canlı GPS konumunu (enlik, uzunluq, sürət) yeniləyir")
    @PreAuthorize("hasRole('DRIVER')")
    public ResponseEntity<DriverLiveLocationDto> updateMyLocation(
            @Valid @RequestBody DriverLocationUpdateRequestDto request
    ) {
        return ResponseEntity.ok(driverService.updateMyLocation(request));
    }

    @GetMapping("/live-locations")
    @Operation(summary = "Şirkətin sürücülərinin canlı GPS konumlarını, sürətini və ONLINE/STALE/OFFLINE statusunu qaytarır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<List<DriverLiveLocationDto>> getLiveLocations(
            @RequestParam(required = false) Long driverId
    ) {
        return ResponseEntity.ok(driverService.getLiveLocations(driverId));
    }
}