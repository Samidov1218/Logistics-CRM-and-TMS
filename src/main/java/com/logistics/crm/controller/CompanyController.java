package com.logistics.crm.controller;

import com.logistics.crm.dto.company.CompanyResponseDto;
import com.logistics.crm.dto.company.CompanySettingsDto;
import com.logistics.crm.dto.company.CompanyUpdateRequestDto;
import com.logistics.crm.service.CompanyLogoStorageService;
import com.logistics.crm.service.CompanyService;
import com.logistics.crm.service.CompanySettingsService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@Tag(name = "Şirkət Profili (Company)", description = "Cari şirkətin məlumatlarına və tarif/anbar ayarlarına baxış və yeniləmə")
@RestController
@RequestMapping("/api/company")
@RequiredArgsConstructor
public class CompanyController {

    private final CompanyService companyService;
    private final CompanySettingsService companySettingsService;

    @GetMapping("/me")
    @Operation(summary = "Cari şirkətin məlumatlarını gətirir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<CompanyResponseDto> getMyCompany() {
        return ResponseEntity.ok(companyService.getMyCompany());
    }

    @PutMapping("/me")
    @Operation(summary = "Cari şirkətin profil məlumatlarını yeniləyir (yalnız ADMIN)")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<CompanyResponseDto> updateMyCompany(@Valid @RequestBody CompanyUpdateRequestDto request) {
        return ResponseEntity.ok(companyService.updateMyCompany(request));
    }

    @GetMapping("/settings")
    @Operation(summary = "Cari şirkətin anbar koordinatları və daxili/beynəlxalq tarif ayarlarını gətirir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<CompanySettingsDto> getMyCompanySettings() {
        return ResponseEntity.ok(companySettingsService.getMyCompanySettings());
    }

    @PutMapping("/settings")
    @Operation(summary = "Cari şirkətin anbar və tarif ayarlarını yeniləyir (yalnız yeni yüklərə təsir edir, ADMIN)")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<CompanySettingsDto> updateMyCompanySettings(@Valid @RequestBody CompanySettingsDto request) {
        return ResponseEntity.ok(companySettingsService.updateMyCompanySettings(request));
    }

    @PostMapping(value = "/settings/logo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Şirkətin faktura loqosunu yükləyir (PNG, JPEG, WEBP, max 2MB — yalnız ADMIN)")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<CompanySettingsDto> uploadCompanyLogo(@RequestParam("file") MultipartFile file) {
        return ResponseEntity.ok(companySettingsService.uploadLogo(file));
    }

    @DeleteMapping("/settings/logo")
    @Operation(summary = "Şirkətin yüklənmiş loqosunu silir (avtomatik vektor emblemə qayıdır — yalnız ADMIN)")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> deleteCompanyLogo() {
        companySettingsService.deleteLogo();
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/settings/logo")
    @Operation(summary = "Cari şirkətin yüklənmiş loqosunu qaytarır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'DRIVER')")
    public ResponseEntity<byte[]> getCompanyLogo() {
        CompanyLogoStorageService.LoadedLogo logo = companySettingsService.getMyCompanyLogo();
        return ResponseEntity.ok()
                .contentType(logo.mediaType())
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=3600")
                .body(logo.bytes());
    }
}
