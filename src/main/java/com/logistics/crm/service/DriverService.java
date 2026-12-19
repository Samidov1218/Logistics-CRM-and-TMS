package com.logistics.crm.service;

import com.logistics.crm.dto.DriverDto;
import com.logistics.crm.dto.driver.DriverLiveLocationDto;
import com.logistics.crm.dto.driver.DriverLocationUpdateRequestDto;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.User;
import com.logistics.crm.enums.DriverLocationStatus;
import com.logistics.crm.enums.Role;
import com.logistics.crm.exception.ResourceConflictException;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.repository.TachographSessionRepository;
import com.logistics.crm.repository.UserRepository;
import com.logistics.crm.util.DistanceCalculatorUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.NoSuchElementException;

@Service
@RequiredArgsConstructor
public class DriverService {

    private static final long ONLINE_THRESHOLD_SECONDS = 120L;

    private final DriverRepository driverRepository;
    private final UserRepository userRepository;
    private final ShipmentRepository shipmentRepository;
    private final TachographSessionRepository tachographSessionRepository;
    private final CurrentUserService currentUserService;
    private final TelematicsAutomationService telematicsAutomationService;
    private final Clock clock;

    @Transactional
    public DriverDto createDriver(DriverDto request) {
        Company currentCompany = currentUserService.getCurrentCompany();

        if (driverRepository.existsByEmailAndCompanyId(request.getEmail(), currentCompany.getId())) {
            throw new IllegalStateException("Bu email ilə sürücü şirkətdə artıq mövcuddur: " + request.getEmail());
        }
        if (driverRepository.existsByVehiclePlateAndCompanyId(request.getVehiclePlate(), currentCompany.getId())) {
            throw new IllegalStateException("Bu qeydiyyat nişanı ilə avtomobil şirkətdə artıq mövcuddur: " + request.getVehiclePlate());
        }

        User linkedUser = userRepository.findByEmailAndCompanyId(request.getEmail(), currentCompany.getId())
                .filter(u -> u.getRole() == Role.DRIVER)
                .filter(u -> driverRepository.findByUserId(u.getId()).isEmpty())
                .orElse(null);

        Driver driver = Driver.builder()
                .firstName(request.getFirstName())
                .lastName(request.getLastName())
                .phone(request.getPhone())
                .email(request.getEmail())
                .vehiclePlate(request.getVehiclePlate())
                .maxCapacity(request.getMaxCapacity())
                .maxVolumeM3(request.getMaxVolumeM3() != null ? request.getMaxVolumeM3() : 82.0)
                .maxPalletCount(request.getMaxPalletCount() != null ? request.getMaxPalletCount() : 33)
                .hasRefrigeration(Boolean.TRUE.equals(request.getHasRefrigeration()))
                .adrCertified(Boolean.TRUE.equals(request.getAdrCertified()))
                .shiftStart(request.getShiftStart())
                .shiftEnd(request.getShiftEnd())
                .isResting(false)
                .company(currentCompany)
                .user(linkedUser)
                .build();

        Driver savedDriver = driverRepository.save(driver);
        return convertToDto(savedDriver);
    }

    @Transactional
    public DriverDto updateDriver(Long id, DriverDto request) {
        Long companyId = currentUserService.getCurrentCompanyId();
        Driver driver = driverRepository.findByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə sürücü tapılmadı: " + id));

        if (driverRepository.existsByEmailAndCompanyIdAndIdNot(request.getEmail(), companyId, id)) {
            throw new IllegalStateException("Bu email ilə başqa sürücü şirkətdə artıq mövcuddur: " + request.getEmail());
        }
        if (driverRepository.existsByVehiclePlateAndCompanyIdAndIdNot(request.getVehiclePlate(), companyId, id)) {
            throw new IllegalStateException("Bu qeydiyyat nişanı ilə başqa avtomobil şirkətdə artıq mövcuddur: " + request.getVehiclePlate());
        }

        driver.setFirstName(request.getFirstName());
        driver.setLastName(request.getLastName());
        driver.setPhone(request.getPhone());
        driver.setEmail(request.getEmail());
        driver.setVehiclePlate(request.getVehiclePlate());
        driver.setMaxCapacity(request.getMaxCapacity());
        if (request.getMaxVolumeM3() != null) {
            driver.setMaxVolumeM3(request.getMaxVolumeM3());
        }
        if (request.getMaxPalletCount() != null) {
            driver.setMaxPalletCount(request.getMaxPalletCount());
        }
        if (request.getHasRefrigeration() != null) {
            driver.setHasRefrigeration(request.getHasRefrigeration());
        }
        if (request.getAdrCertified() != null) {
            driver.setAdrCertified(request.getAdrCertified());
        }
        driver.setShiftStart(request.getShiftStart());
        driver.setShiftEnd(request.getShiftEnd());

        return convertToDto(driverRepository.save(driver));
    }

    @Transactional
    public void deleteDriver(Long id) {
        Long companyId = currentUserService.getCurrentCompanyId();
        Driver driver = driverRepository.findByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə sürücü tapılmadı: " + id));

        if (shipmentRepository.existsByDriverIdAndCompanyId(id, companyId)) {
            throw new IllegalStateException("Bu sürücüyə bağlı yüklər mövcuddur, silinə bilməz!");
        }
        tachographSessionRepository.deleteByDriverId(id);
        driverRepository.delete(driver);
    }

    @Transactional(readOnly = true)
    public Page<DriverDto> getAllDrivers(String search, Boolean resting, Pageable pageable) {
        Long companyId = currentUserService.getCurrentCompanyId();
        String trimmedSearch = (search != null && !search.isBlank()) ? search.trim() : null;
        Page<Driver> page = (trimmedSearch != null || resting != null)
                ? driverRepository.searchByCompanyId(companyId, trimmedSearch, resting, pageable)
                : driverRepository.findByCompanyId(companyId, pageable);
        return page.map(this::convertToDto);
    }

    @Transactional(readOnly = true)
    public DriverDto getDriverById(Long id) {
        Driver driver = driverRepository.findByIdAndCompanyId(id, currentUserService.getCurrentCompanyId())
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə sürücü tapılmadı: " + id));
        return convertToDto(driver);
    }

    @Transactional
    public DriverLiveLocationDto updateMyLocation(DriverLocationUpdateRequestDto request) {
        User currentUser = currentUserService.getCurrentUser();
        Long companyId = currentUserService.getCurrentCompanyId();

        Driver driver = driverRepository.findByUserIdAndCompanyId(currentUser.getId(), companyId)
                .or(() -> driverRepository.findByEmailAndCompanyId(currentUser.getEmail(), companyId))
                .orElseThrow(() -> new NoSuchElementException("Bu hesaba bağlı sürücü profili tapılmadı: " + currentUser.getEmail()));

        if (Boolean.TRUE.equals(driver.getIsResting())) {
            boolean movingSpeed = request.getSpeedKmh() != null && request.getSpeedKmh() > 0.0;
            boolean movedMoreThan50Meters = false;
            if (driver.getCurrentLatitude() != null && driver.getCurrentLongitude() != null) {
                double distanceMeters = DistanceCalculatorUtil.calculateDistance(
                        driver.getCurrentLatitude(),
                        driver.getCurrentLongitude(),
                        request.getLatitude(),
                        request.getLongitude()
                ) * 1000.0;
                movedMoreThan50Meters = distanceMeters > 50.0;
            }
            if (movingSpeed || movedMoreThan50Meters) {
                throw new ResourceConflictException(
                        "Sürücü hazırda AETR istirahət rejimindədir. Hərəkətə davam etmək üçün əvvəlcə istirahəti bitirin."
                );
            }
        }

        Double prevLat = driver.getCurrentLatitude();
        Double prevLng = driver.getCurrentLongitude();

        LocalDateTime now = LocalDateTime.now(clock);
        driver.setCurrentLatitude(request.getLatitude());
        driver.setCurrentLongitude(request.getLongitude());
        driver.setCurrentSpeedKmh(request.getSpeedKmh());
        driver.setLastLocationUpdatedAt(now);

        Driver saved = driverRepository.save(driver);
        telematicsAutomationService.processDriverLocationUpdate(
                saved,
                prevLat,
                prevLng,
                request.getLatitude(),
                request.getLongitude(),
                request.getSpeedKmh()
        );
        return toLiveLocationDto(saved, now);
    }

    @Transactional(readOnly = true)
    public List<DriverLiveLocationDto> getLiveLocations(Long driverId) {
        Long companyId = currentUserService.getCurrentCompanyId();
        LocalDateTime now = LocalDateTime.now(clock);

        if (driverId != null) {
            Driver driver = driverRepository.findByIdAndCompanyId(driverId, companyId)
                    .orElseThrow(() -> new NoSuchElementException("Bu ID ilə sürücü tapılmadı: " + driverId));
            return List.of(toLiveLocationDto(driver, now));
        }

        return driverRepository.findByCompanyId(companyId)
                .stream()
                .map(d -> toLiveLocationDto(d, now))
                .toList();
    }

    public DriverLiveLocationDto toLiveLocationDto(Driver driver, LocalDateTime referenceTime) {
        boolean hasCoords = driver.getCurrentLatitude() != null && driver.getCurrentLongitude() != null;
        DriverLocationStatus status;
        Long secondsSinceLastUpdate = null;

        if (!hasCoords) {
            status = DriverLocationStatus.OFFLINE;
        } else if (driver.getLastLocationUpdatedAt() == null) {
            status = DriverLocationStatus.STALE;
        } else {
            long elapsedSeconds = Math.max(0L, Duration.between(driver.getLastLocationUpdatedAt(), referenceTime).getSeconds());
            secondsSinceLastUpdate = elapsedSeconds;
            status = (elapsedSeconds <= ONLINE_THRESHOLD_SECONDS)
                    ? DriverLocationStatus.ONLINE
                    : DriverLocationStatus.STALE;
        }

        boolean resting = Boolean.TRUE.equals(driver.getIsResting());
        return DriverLiveLocationDto.builder()
                .driverId(driver.getId())
                .driverFullName(driver.getFirstName() + " " + driver.getLastName())
                .vehiclePlate(driver.getVehiclePlate())
                .isResting(resting)
                .resting(resting)
                .currentLatitude(driver.getCurrentLatitude())
                .currentLongitude(driver.getCurrentLongitude())
                .currentSpeedKmh(driver.getCurrentSpeedKmh())
                .lastLocationUpdatedAt(driver.getLastLocationUpdatedAt())
                .secondsSinceLastUpdate(secondsSinceLastUpdate)
                .status(status)
                .build();
    }

    private DriverDto convertToDto(Driver driver) {
        return DriverDto.builder()
                .id(driver.getId())
                .firstName(driver.getFirstName())
                .lastName(driver.getLastName())
                .phone(driver.getPhone())
                .email(driver.getEmail())
                .vehiclePlate(driver.getVehiclePlate())
                .maxCapacity(driver.getMaxCapacity())
                .maxVolumeM3(driver.getMaxVolumeM3())
                .maxPalletCount(driver.getMaxPalletCount())
                .hasRefrigeration(Boolean.TRUE.equals(driver.getHasRefrigeration()))
                .adrCertified(Boolean.TRUE.equals(driver.getAdrCertified()))
                .isResting(driver.getIsResting())
                .shiftStart(driver.getShiftStart())
                .shiftEnd(driver.getShiftEnd())
                .userId(driver.getUser() != null ? driver.getUser().getId() : null)
                .build();
    }
}