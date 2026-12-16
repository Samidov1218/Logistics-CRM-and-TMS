package com.logistics.crm.controller;

import com.logistics.crm.dto.auth.AuthenticationRequest;
import com.logistics.crm.dto.auth.AuthenticationResponse;
import com.logistics.crm.dto.auth.ChangePasswordRequest;
import com.logistics.crm.dto.auth.CompanyRegisterRequest;
import com.logistics.crm.dto.auth.RefreshTokenRequest;
import com.logistics.crm.dto.auth.UserProfileResponse;
import com.logistics.crm.service.AuthService;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;

    @PostMapping("/register-company")
    @Operation(summary = "Yeni loqistika şirkəti və onun ilk ADMIN hesabını qeydiyyatdan keçirir")
    public ResponseEntity<AuthenticationResponse> registerCompany(@Valid @RequestBody CompanyRegisterRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(authService.registerCompany(request));
    }

    @PostMapping("/login")
    @Operation(summary = "Email və şifrə ilə giriş edib Access + Refresh token alır")
    public ResponseEntity<AuthenticationResponse> authenticate(@Valid @RequestBody AuthenticationRequest request) {
        return ResponseEntity.ok(authService.authenticate(request));
    }

    @PostMapping("/refresh")
    @Operation(summary = "Refresh token ilə yeni Access + Refresh token alır (token rotation)")
    public ResponseEntity<AuthenticationResponse> refreshToken(@Valid @RequestBody RefreshTokenRequest request) {
        return ResponseEntity.ok(authService.refreshToken(request));
    }

    @PostMapping("/logout")
    @Operation(summary = "Refresh tokeni ləğv edərək sessiyanı bağlayır")
    public ResponseEntity<Void> logout(@Valid @RequestBody RefreshTokenRequest request) {
        authService.logout(request);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/me")
    @Operation(summary = "Hazırda daxil olmuş istifadəçinin profil məlumatlarını qaytarır")
    public ResponseEntity<UserProfileResponse> getCurrentProfile() {
        return ResponseEntity.ok(authService.getCurrentProfile());
    }

    @PutMapping("/change-password")
    @Operation(summary = "Cari istifadəçinin şifrəsini yeniləyir və köhnə sessiyaları bağlayır")
    public ResponseEntity<Void> changePassword(@Valid @RequestBody ChangePasswordRequest request) {
        authService.changePassword(request);
        return ResponseEntity.noContent().build();
    }
}