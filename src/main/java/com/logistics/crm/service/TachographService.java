package com.logistics.crm.service;

import com.logistics.crm.dto.tachograph.TachographStatusDto;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.entity.ShipmentHistory;
import com.logistics.crm.entity.TachographSession;
import com.logistics.crm.entity.User;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.enums.TachographSessionType;
import com.logistics.crm.enums.TachographWarningLevel;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.ShipmentHistoryRepository;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.repository.TachographSessionRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class TachographService {

    public static final int MAX_CONTINUOUS_DRIVING_MINUTES = 270; // 4.5 saat
    public static final int WARNING_CONTINUOUS_DRIVING_MINUTES = 240; // 4 saat
    public static final int REQUIRED_BREAK_MINUTES = 45; // 45 dəq fasilə
    public static final int MAX_DAILY_DRIVING_MINUTES = 540; // 9 saat
    public static final int WARNING_DAILY_DRIVING_MINUTES = 480; // 8 saat

    private final DriverRepository driverRepository;
    private final ShipmentRepository shipmentRepository;
    private final ShipmentHistoryRepository historyRepository;
    private final TachographSessionRepository sessionRepository;
    private final CurrentUserService currentUserService;
    private final Clock clock;

    @Transactional
    public String startRest(Long driverId) {
        Long companyId = currentUserService.getCurrentCompanyId();

        Driver driver = driverRepository.findByIdAndCompanyId(driverId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Sürücü tapılmadı: " + driverId));

        return startRestForDriver(driver, companyId);
    }

    @Transactional
    public String endRest(Long driverId) {
        Long companyId = currentUserService.getCurrentCompanyId();

        Driver driver = driverRepository.findByIdAndCompanyId(driverId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Sürücü tapılmadı: " + driverId));

        return endRestForDriver(driver, companyId);
    }

    @Transactional
    public String startMyRest() {
        Driver driver = resolveCurrentDriver();
        return startRestForDriver(driver, currentUserService.getCurrentCompanyId());
    }

    @Transactional
    public String endMyRest() {
        Driver driver = resolveCurrentDriver();
        return endRestForDriver(driver, currentUserService.getCurrentCompanyId());
    }

    @Transactional(readOnly = true)
    public TachographStatusDto getDriverStatus(Long driverId) {
        Long companyId = currentUserService.getCurrentCompanyId();
        Driver driver = driverRepository.findByIdAndCompanyId(driverId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Sürücü tapılmadı: " + driverId));
        return evaluateDriverAetrStatus(driver, companyId);
    }

    @Transactional(readOnly = true)
    public TachographStatusDto getMyStatus() {
        Driver driver = resolveCurrentDriver();
        return evaluateDriverAetrStatus(driver, currentUserService.getCurrentCompanyId());
    }

    @Transactional(readOnly = true)
    public TachographStatusDto evaluateDriverAetrStatus(Driver driver, Long companyId) {
        LocalDateTime now = LocalDateTime.now(clock);
        LocalDateTime startOfDay = now.toLocalDate().atStartOfDay();
        // Gecədən qalan fasiləsiz sürüş/istirahəti də tutmaq üçün son 24 saatı oxuyuruq
        LocalDateTime lookback = startOfDay.minusHours(12);

        List<TachographSession> sessions = sessionRepository.findRecentSessionsForDriver(
                driver.getId(), companyId, lookback
        );

        long dailyDrivingMinutes = 0;
        long continuousDrivingMinutes = 0;
        TachographSession activeSession = null;

        for (TachographSession session : sessions) {
            LocalDateTime start = session.getStartedAt();
            LocalDateTime end = session.getEndedAt() != null ? session.getEndedAt() : now;
            if (session.getEndedAt() == null) {
                activeSession = session;
            }
            if (end.isBefore(start)) {
                continue;
            }

            long fullMinutes = Duration.between(start, end).toMinutes();

            if (session.getSessionType() == TachographSessionType.DRIVING) {
                // Günlük cəm (yalnız bu günün hüdudlarında olan dəqiqələr)
                LocalDateTime clampedStart = start.isBefore(startOfDay) ? startOfDay : start;
                if (!end.isBefore(clampedStart)) {
                    dailyDrivingMinutes += Duration.between(clampedStart, end).toMinutes();
                }
                continuousDrivingMinutes += fullMinutes;
            } else if (session.getSessionType() == TachographSessionType.REST) {
                // AETR qaydası: ən azı 45 dəqiqəlik istirahət fasiləsiz sürüş sayğacını sıfırlayır
                if (fullMinutes >= REQUIRED_BREAK_MINUTES) {
                    continuousDrivingMinutes = 0;
                }
            }
        }

        long remainingContinuous = Math.max(0, MAX_CONTINUOUS_DRIVING_MINUTES - continuousDrivingMinutes);
        long remainingDaily = Math.max(0, MAX_DAILY_DRIVING_MINUTES - dailyDrivingMinutes);

        TachographWarningLevel level;
        String message;

        if (dailyDrivingMinutes >= MAX_DAILY_DRIVING_MINUTES) {
            level = TachographWarningLevel.VIOLATION;
            message = "AETR pozuntusu: Gündəlik maksimum sürüş limiti (9 saat / 540 dəq) aşılıb!";
        } else if (continuousDrivingMinutes >= MAX_CONTINUOUS_DRIVING_MINUTES) {
            level = TachographWarningLevel.VIOLATION;
            message = "AETR pozuntusu: Fasiləsiz sürüş limiti (4.5 saat / 270 dəq) aşılıb, ən azı 45 dəqiqə istirahət məcburidir!";
        } else if (dailyDrivingMinutes >= WARNING_DAILY_DRIVING_MINUTES) {
            level = TachographWarningLevel.WARNING;
            message = "Xəbərdarlıq: Gündəlik sürüş limitinə " + remainingDaily + " dəqiqə qalıb.";
        } else if (continuousDrivingMinutes >= WARNING_CONTINUOUS_DRIVING_MINUTES) {
            level = TachographWarningLevel.WARNING;
            message = "Xəbərdarlıq: Fasiləsiz sürüş limitinə " + remainingContinuous + " dəqiqə qalıb.";
        } else {
            level = TachographWarningLevel.OK;
            message = "AETR sürüş saatları norma daxilindədir.";
        }

        return TachographStatusDto.builder()
                .driverId(driver.getId())
                .driverFullName(driver.getFirstName() + " " + driver.getLastName())
                .vehiclePlate(driver.getVehiclePlate())
                .isResting(driver.getIsResting())
                .activeSessionType(activeSession != null ? activeSession.getSessionType().name() : null)
                .activeSessionStartedAt(activeSession != null ? activeSession.getStartedAt() : null)
                .continuousDrivingMinutes(continuousDrivingMinutes)
                .dailyDrivingMinutes(dailyDrivingMinutes)
                .remainingContinuousMinutes(remainingContinuous)
                .remainingDailyMinutes(remainingDaily)
                .maxContinuousDrivingMinutes(MAX_CONTINUOUS_DRIVING_MINUTES)
                .maxDailyDrivingMinutes(MAX_DAILY_DRIVING_MINUTES)
                .requiredBreakMinutes(REQUIRED_BREAK_MINUTES)
                .warningLevel(level)
                .warningLevelDisplayName(level.getDisplayName())
                .warningMessage(message)
                .build();
    }

    @Transactional
    public void startDrivingSessionIfNeeded(Driver driver) {
        if (driver == null || driver.getCompany() == null) {
            return;
        }
        Long companyId = driver.getCompany().getId();
        LocalDateTime now = LocalDateTime.now(clock);

        Optional<TachographSession> openOpt = sessionRepository
                .findFirstByDriverIdAndCompanyIdAndEndedAtIsNullOrderByStartedAtDesc(driver.getId(), companyId);

        if (openOpt.isPresent()) {
            TachographSession open = openOpt.get();
            if (open.getSessionType() == TachographSessionType.DRIVING) {
                return; // Artıq aktiv sürüş sessiyası gedir
            }
            open.setEndedAt(now);
            sessionRepository.save(open);
        }

        sessionRepository.save(TachographSession.builder()
                .driver(driver)
                .company(driver.getCompany())
                .sessionType(TachographSessionType.DRIVING)
                .startedAt(now)
                .build());
    }

    @Transactional
    public void stopDrivingSessionIfNoMovingShipments(Driver driver) {
        if (driver == null || driver.getCompany() == null) {
            return;
        }
        Long companyId = driver.getCompany().getId();
        List<Shipment> stillMoving = shipmentRepository.findByDriverIdAndCompanyIdAndStatusIn(
                driver.getId(), companyId, List.of(ShipmentStatus.ON_ROUTE, ShipmentStatus.TRANSIT)
        );
        if (!stillMoving.isEmpty()) {
            return;
        }

        sessionRepository.findFirstByDriverIdAndCompanyIdAndEndedAtIsNullOrderByStartedAtDesc(driver.getId(), companyId)
                .filter(s -> s.getSessionType() == TachographSessionType.DRIVING)
                .ifPresent(open -> {
                    open.setEndedAt(LocalDateTime.now(clock));
                    sessionRepository.save(open);
                });
    }

    @Transactional(readOnly = true)
    public LocalDateTime getActiveRestStartedAt(Long driverId, Long companyId) {
        if (driverId == null || companyId == null) {
            return null;
        }
        return sessionRepository
                .findFirstByDriverIdAndCompanyIdAndEndedAtIsNullOrderByStartedAtDesc(driverId, companyId)
                .filter(s -> s.getSessionType() == TachographSessionType.REST)
                .map(TachographSession::getStartedAt)
                .orElse(null);
    }

    private Driver resolveCurrentDriver() {
        User currentUser = currentUserService.getCurrentUser();
        Long companyId = currentUserService.getCurrentCompanyId();
        return driverRepository.findByUserIdAndCompanyId(currentUser.getId(), companyId)
                .or(() -> driverRepository.findByEmailAndCompanyId(currentUser.getEmail(), companyId))
                .orElseThrow(() -> new NoSuchElementException("Cari istifadəçiyə bağlı sürücü profili tapılmadı: " + currentUser.getEmail()));
    }

    private String startRestForDriver(Driver driver, Long companyId) {
        LocalDateTime now = LocalDateTime.now(clock);

        driver.setIsResting(true);
        driverRepository.save(driver);

        // Açıq DRIVING sessiyası varsa bağla və REST sessiyası başlat
        Optional<TachographSession> openOpt = sessionRepository
                .findFirstByDriverIdAndCompanyIdAndEndedAtIsNullOrderByStartedAtDesc(driver.getId(), companyId);
        if (openOpt.isPresent()) {
            TachographSession open = openOpt.get();
            if (open.getSessionType() != TachographSessionType.REST) {
                open.setEndedAt(now);
                sessionRepository.save(open);
                sessionRepository.save(TachographSession.builder()
                        .driver(driver)
                        .company(driver.getCompany())
                        .sessionType(TachographSessionType.REST)
                        .startedAt(now)
                        .build());
            }
        } else {
            sessionRepository.save(TachographSession.builder()
                    .driver(driver)
                    .company(driver.getCompany())
                    .sessionType(TachographSessionType.REST)
                    .startedAt(now)
                    .build());
        }

        // Bütün aktiv (terminal olmayan) yüklərin tarixçəsinə AETR istirahəti qeydini yaz (ON_ROUTE/TRANSIT isə SERVICING-ə alınır)
        List<Shipment> activeShipments = shipmentRepository.findByDriverIdAndCompanyIdAndStatusIn(
                driver.getId(), companyId, new ArrayList<>(ShipmentStatus.ACTIVE)
        );
        for (Shipment shipment : activeShipments) {
            if (shipment.getStatus() == ShipmentStatus.ON_ROUTE || shipment.getStatus() == ShipmentStatus.TRANSIT) {
                shipment.setPreviousStatus(shipment.getStatus());
                shipment.setStatus(ShipmentStatus.SERVICING);
                shipmentRepository.save(shipment);
            }

            historyRepository.save(ShipmentHistory.builder()
                    .shipment(shipment)
                    .status(shipment.getStatus())
                    .description("Sürücü AETR istirahətinə çıxdı — nəqliyyat vasitəsi fasilədədir.")
                    .timestamp(now)
                    .build());
        }
        return "Sürücü və TIR istirahət rejiminə keçdi.";
    }

    private String endRestForDriver(Driver driver, Long companyId) {
        LocalDateTime now = LocalDateTime.now(clock);

        driver.setIsResting(false);
        driverRepository.save(driver);

        // Açıq REST sessiyasının müddətini hesabla və bağla
        long restMinutes = 0L;
        Optional<TachographSession> openRestOpt = sessionRepository
                .findFirstByDriverIdAndCompanyIdAndEndedAtIsNullOrderByStartedAtDesc(driver.getId(), companyId)
                .filter(s -> s.getSessionType() == TachographSessionType.REST);
        if (openRestOpt.isPresent()) {
            TachographSession openRest = openRestOpt.get();
            if (openRest.getStartedAt() != null && !now.isBefore(openRest.getStartedAt())) {
                restMinutes = Duration.between(openRest.getStartedAt(), now).toMinutes();
            }
            openRest.setEndedAt(now);
            sessionRepository.save(openRest);
        }

        // Bütün aktiv yüklərin tarixçəsinə AETR istirahətinin bitməsini yaz; SERVICING olanları əvvəlki statusa bərpa et
        List<Shipment> activeShipments = shipmentRepository.findByDriverIdAndCompanyIdAndStatusIn(
                driver.getId(), companyId, new ArrayList<>(ShipmentStatus.ACTIVE)
        );
        boolean restoredMoving = false;
        String endRestDescription = "Sürücü AETR istirahətini bitirdi (" + restMinutes + " dəq) — daşıma davam edir.";

        for (Shipment shipment : activeShipments) {
            if (shipment.getStatus() == ShipmentStatus.SERVICING) {
                ShipmentStatus restoredStatus = shipment.getPreviousStatus() != null
                        ? shipment.getPreviousStatus()
                        : ShipmentStatus.ON_ROUTE;
                shipment.setStatus(restoredStatus);
                shipment.setPreviousStatus(null);
                shipmentRepository.save(shipment);
                restoredMoving = true;
            }

            historyRepository.save(ShipmentHistory.builder()
                    .shipment(shipment)
                    .status(shipment.getStatus())
                    .description(endRestDescription)
                    .timestamp(now)
                    .build());
        }

        if (restoredMoving) {
            startDrivingSessionIfNeeded(driver);
        }

        return "Sürücü istirahəti bitirdi, hərəkət bərpa olundu.";
    }
}