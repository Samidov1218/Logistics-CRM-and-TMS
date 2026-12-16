package com.logistics.crm.service;

import com.logistics.crm.dto.auth.AuthenticationRequest;
import com.logistics.crm.dto.auth.AuthenticationResponse;
import com.logistics.crm.dto.auth.ChangePasswordRequest;
import com.logistics.crm.dto.auth.CompanyRegisterRequest;
import com.logistics.crm.dto.auth.RefreshTokenRequest;
import com.logistics.crm.dto.auth.UserProfileResponse;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.Customer;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.RefreshToken;
import com.logistics.crm.entity.User;
import com.logistics.crm.enums.Role;
import com.logistics.crm.repository.CompanyRepository;
import com.logistics.crm.repository.CustomerRepository;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.RefreshTokenRepository;
import com.logistics.crm.repository.UserRepository;
import com.logistics.crm.security.JwtService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.NoSuchElementException;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final CompanyRepository companyRepository;
    private final DriverRepository driverRepository;
    private final CustomerRepository customerRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final CurrentUserService currentUserService;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final AuthenticationManager authenticationManager;
    private final Clock clock;

    @Value("${jwt.refresh-expiration-days:7}")
    private long refreshExpirationDays;

    @Transactional
    public AuthenticationResponse registerCompany(CompanyRegisterRequest request) {
        if (companyRepository.existsByName(request.getCompanyName())) {
            throw new IllegalStateException("Bu adda şirkət artıq qeydiyyatdan keçib: " + request.getCompanyName());
        }
        if (companyRepository.existsByTaxNumber(request.getTaxNumber())) {
            throw new IllegalStateException("Bu VÖEN ilə şirkət artıq mövcuddur: " + request.getTaxNumber());
        }
        if (userRepository.findByEmail(request.getAdminEmail()).isPresent()) {
            throw new IllegalStateException("Bu email artıq istifadə olunub: " + request.getAdminEmail());
        }

        Company company = Company.builder()
                .name(request.getCompanyName())
                .taxNumber(request.getTaxNumber())
                .address(request.getAddress())
                .contactEmail(request.getAdminEmail())
                .contactPhone(request.getContactPhone())
                .isActive(true)
                .build();
        Company savedCompany = companyRepository.save(company);

        User adminUser = User.builder()
                .email(request.getAdminEmail())
                .password(passwordEncoder.encode(request.getAdminPassword()))
                .role(Role.ADMIN)
                .company(savedCompany)
                .build();
        User savedAdmin = userRepository.save(adminUser);

        return issueTokens(savedAdmin);
    }

    @Transactional
    public AuthenticationResponse authenticate(AuthenticationRequest request) {
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.getEmail(), request.getPassword())
        );

        User user = userRepository.findByEmail(request.getEmail())
                .orElseThrow(() -> new NoSuchElementException("İstifadəçi tapılmadı"));

        return issueTokens(user);
    }

    @Transactional
    public AuthenticationResponse refreshToken(RefreshTokenRequest request) {
        RefreshToken existing = refreshTokenRepository.findByToken(request.getRefreshToken())
                .orElseThrow(() -> new BadCredentialsException("Refresh token etibarsızdır!"));

        LocalDateTime now = LocalDateTime.now(clock);
        if (existing.isRevoked() || existing.getExpiresAt().isBefore(now)) {
            throw new BadCredentialsException("Refresh token vaxtı bitib və ya ləğv edilib!");
        }

        User user = existing.getUser();
        if (!user.isEnabled()) {
            throw new DisabledException("Hesabınız və ya şirkətiniz deaktiv edilib!");
        }

        // Token rotation: köhnə refresh token ləğv olunur, yenisi verilir
        existing.setRevoked(true);
        refreshTokenRepository.save(existing);

        return issueTokens(user);
    }

    @Transactional
    public void logout(RefreshTokenRequest request) {
        refreshTokenRepository.findByToken(request.getRefreshToken())
                .ifPresent(rt -> {
                    rt.setRevoked(true);
                    refreshTokenRepository.save(rt);
                });
    }

    @Transactional(readOnly = true)
    public UserProfileResponse getCurrentProfile() {
        User currentUser = currentUserService.getCurrentUser();
        Company company = currentUser.getCompany();

        Long driverId = null;
        Long customerId = null;
        if (company != null) {
            driverId = driverRepository.findByUserIdAndCompanyId(currentUser.getId(), company.getId())
                    .map(Driver::getId)
                    .orElse(null);
            customerId = customerRepository.findByUserIdAndCompanyId(currentUser.getId(), company.getId())
                    .map(Customer::getId)
                    .orElse(null);
        }

        return UserProfileResponse.builder()
                .id(currentUser.getId())
                .email(currentUser.getEmail())
                .role(currentUser.getRole())
                .companyId(company != null ? company.getId() : null)
                .companyName(company != null ? company.getName() : null)
                .driverId(driverId)
                .customerId(customerId)
                .build();
    }

    @Transactional
    public void changePassword(ChangePasswordRequest request) {
        User currentUser = currentUserService.getCurrentUser();
        User managedUser = userRepository.findById(currentUser.getId())
                .orElseThrow(() -> new NoSuchElementException("İstifadəçi tapılmadı"));

        if (!passwordEncoder.matches(request.getCurrentPassword(), managedUser.getPassword())) {
            throw new IllegalArgumentException("Cari şifrə yanlışdır!");
        }

        if (request.getCurrentPassword().equals(request.getNewPassword())) {
            throw new IllegalArgumentException("Yeni şifrə cari şifrə ilə eyni ola bilməz!");
        }

        managedUser.setPassword(passwordEncoder.encode(request.getNewPassword()));
        userRepository.save(managedUser);

        // Bütün köhnə sessiyaları ləğv edirik
        refreshTokenRepository.revokeAllActiveByUserId(managedUser.getId());
    }

    private AuthenticationResponse issueTokens(User user) {
        String accessToken = jwtService.generateToken(user);
        LocalDateTime now = LocalDateTime.now(clock);

        RefreshToken refreshToken = RefreshToken.builder()
                .token(UUID.randomUUID().toString() + "-" + UUID.randomUUID())
                .user(user)
                .createdAt(now)
                .expiresAt(now.plusDays(refreshExpirationDays))
                .revoked(false)
                .build();
        refreshTokenRepository.save(refreshToken);

        return AuthenticationResponse.builder()
                .token(accessToken)
                .refreshToken(refreshToken.getToken())
                .build();
    }
}