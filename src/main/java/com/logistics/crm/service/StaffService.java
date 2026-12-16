package com.logistics.crm.service;

import com.logistics.crm.dto.user.CreateStaffRequest;
import com.logistics.crm.dto.user.ResetStaffPasswordRequest;
import com.logistics.crm.dto.user.StaffResponseDto;
import com.logistics.crm.dto.user.UpdateStaffRoleRequest;
import com.logistics.crm.dto.user.UpdateStaffStatusRequest;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.User;
import com.logistics.crm.enums.Role;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.RefreshTokenRepository;
import com.logistics.crm.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class StaffService {

    private final UserRepository userRepository;
    private final DriverRepository driverRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final CurrentUserService currentUserService;

    @Transactional
    public StaffResponseDto addStaff(CreateStaffRequest request) {
        if (request.getRole() == Role.CUSTOMER) {
            throw new IllegalArgumentException("İşçi kimi yalnız ADMIN, DISPATCHER və ya DRIVER əlavə edilə bilər!");
        }

        if (userRepository.findByEmail(request.getEmail()).isPresent()) {
            throw new IllegalStateException("Bu email artıq sistemdə qeydiyyatdan keçib: " + request.getEmail());
        }

        Company currentCompany = currentUserService.getCurrentCompany();

        User staffUser = User.builder()
                .email(request.getEmail())
                .password(passwordEncoder.encode(request.getPassword()))
                .role(request.getRole())
                .company(currentCompany)
                .build();

        User saved = userRepository.save(staffUser);

        Long driverId = null;
        if (request.getRole() == Role.DRIVER) {
            driverId = linkOrCreateDriverProfile(request, saved, currentCompany);
        }

        return convertToDto(saved, driverId);
    }

    private Long linkOrCreateDriverProfile(CreateStaffRequest request, User savedUser, Company company) {
        Optional<Driver> existingDriverOpt = driverRepository.findByEmailAndCompanyId(request.getEmail(), company.getId());
        if (existingDriverOpt.isPresent()) {
            Driver existingDriver = existingDriverOpt.get();
            if (existingDriver.getUser() == null) {
                existingDriver.setUser(savedUser);
                driverRepository.save(existingDriver);
            }
            return existingDriver.getId();
        }

        boolean hasProfileDetails = hasText(request.getFirstName())
                && hasText(request.getLastName())
                && hasText(request.getPhone())
                && hasText(request.getVehiclePlate());

        if (hasProfileDetails) {
            if (driverRepository.existsByVehiclePlateAndCompanyId(request.getVehiclePlate(), company.getId())) {
                throw new IllegalStateException("Bu qeydiyyat nişanı ilə avtomobil şirkətdə artıq mövcuddur: " + request.getVehiclePlate());
            }
            Driver newDriver = Driver.builder()
                    .firstName(request.getFirstName().trim())
                    .lastName(request.getLastName().trim())
                    .phone(request.getPhone().trim())
                    .email(savedUser.getEmail())
                    .vehiclePlate(request.getVehiclePlate().trim())
                    .maxCapacity(request.getMaxCapacity())
                    .shiftStart(request.getShiftStart())
                    .shiftEnd(request.getShiftEnd())
                    .isResting(false)
                    .company(company)
                    .user(savedUser)
                    .build();
            return driverRepository.save(newDriver).getId();
        }

        // Nullable @OneToOne: sürücü profili sonradan DriverService ilə yaradılanda avtomatik bağlanacaq
        return null;
    }

    private boolean hasText(String value) {
        return value != null && !value.isBlank();
    }

    @Transactional(readOnly = true)
    public List<StaffResponseDto> getCompanyStaff() {
        Long companyId = currentUserService.getCurrentCompanyId();
        return userRepository.findByCompanyId(companyId)
                .stream()
                .map(user -> {
                    Long driverId = driverRepository.findByUserIdAndCompanyId(user.getId(), companyId)
                            .map(Driver::getId)
                            .orElse(null);
                    return convertToDto(user, driverId);
                })
                .toList();
    }

    @Transactional
    public StaffResponseDto updateStaffStatus(Long userId, UpdateStaffStatusRequest request) {
        User currentUser = currentUserService.getCurrentUser();
        if (currentUser.getId().equals(userId) && Boolean.FALSE.equals(request.getActive())) {
            throw new IllegalStateException("Öz admin hesabınızı deaktiv edə bilməzsiniz!");
        }

        Long companyId = currentUserService.getCurrentCompanyId();
        User targetUser = userRepository.findByIdAndCompanyId(userId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə işçi tapılmadı: " + userId));

        targetUser.setActive(request.getActive());
        User saved = userRepository.save(targetUser);

        if (Boolean.FALSE.equals(request.getActive())) {
            refreshTokenRepository.revokeAllActiveByUserId(saved.getId());
        }

        Long driverId = driverRepository.findByUserIdAndCompanyId(saved.getId(), companyId)
                .map(Driver::getId)
                .orElse(null);
        return convertToDto(saved, driverId);
    }

    @Transactional
    public StaffResponseDto updateStaffRole(Long userId, UpdateStaffRoleRequest request) {
        if (request.getRole() == Role.CUSTOMER) {
            throw new IllegalArgumentException("İşçi rolu CUSTOMER ola bilməz! Yalnız ADMIN, DISPATCHER və ya DRIVER seçilə bilər.");
        }

        User currentUser = currentUserService.getCurrentUser();
        if (currentUser.getId().equals(userId)) {
            throw new IllegalStateException("Öz admin rolunuzu dəyişə bilməzsiniz!");
        }

        Long companyId = currentUserService.getCurrentCompanyId();
        User targetUser = userRepository.findByIdAndCompanyId(userId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə işçi tapılmadı: " + userId));

        targetUser.setRole(request.getRole());
        User saved = userRepository.save(targetUser);

        // Rol dəyişdiyi üçün köhnə refresh tokenlər bağlanır ki, yeni rolla token alınsın
        refreshTokenRepository.revokeAllActiveByUserId(saved.getId());

        Long driverId = driverRepository.findByUserIdAndCompanyId(saved.getId(), companyId)
                .map(Driver::getId)
                .orElse(null);
        return convertToDto(saved, driverId);
    }

    @Transactional
    public void resetStaffPassword(Long userId, ResetStaffPasswordRequest request) {
        Long companyId = currentUserService.getCurrentCompanyId();
        User targetUser = userRepository.findByIdAndCompanyId(userId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə işçi tapılmadı: " + userId));

        targetUser.setPassword(passwordEncoder.encode(request.getNewPassword()));
        userRepository.save(targetUser);
        refreshTokenRepository.revokeAllActiveByUserId(targetUser.getId());
    }

    @Transactional
    public void deleteStaff(Long userId) {
        User currentUser = currentUserService.getCurrentUser();
        if (currentUser.getId().equals(userId)) {
            throw new IllegalStateException("Öz admin hesabınızı silə bilməzsiniz!");
        }

        Long companyId = currentUserService.getCurrentCompanyId();
        User targetUser = userRepository.findByIdAndCompanyId(userId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə işçi tapılmadı: " + userId));

        driverRepository.findByUserIdAndCompanyId(targetUser.getId(), companyId)
                .ifPresent(driver -> {
                    driver.setUser(null);
                    driverRepository.save(driver);
                });

        refreshTokenRepository.deleteByUserId(targetUser.getId());
        userRepository.delete(targetUser);
    }

    private StaffResponseDto convertToDto(User user, Long driverId) {
        return StaffResponseDto.builder()
                .id(user.getId())
                .email(user.getEmail())
                .role(user.getRole())
                .roleDisplayName(user.getRole() != null ? user.getRole().getDisplayName() : null)
                .companyName(user.getCompany() != null ? user.getCompany().getName() : null)
                .driverId(driverId)
                .active(user.isUserActive())
                .build();
    }
}