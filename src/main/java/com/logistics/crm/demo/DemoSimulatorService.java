package com.logistics.crm.demo;

import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.entity.User;
import com.logistics.crm.enums.Role;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.exception.ResourceConflictException;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.service.CurrentUserService;
import com.logistics.crm.service.TelematicsAutomationService;
import com.logistics.crm.service.TelematicsAutomationService.TelematicsUpdateResult;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import lombok.Setter;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
@ConditionalOnProperty(name = "app.demo-simulator.enabled", havingValue = "true", matchIfMissing = true)
public class DemoSimulatorService {

    public static final double DEFAULT_SPEED_KMH = 72.0;
    private static final double COORD_EPSILON = 1e-6;
    private static final int INTERMEDIATE_STOP_PAUSE_TICKS = 2;

    private final DriverRepository driverRepository;
    private final ShipmentRepository shipmentRepository;
    private final CurrentUserService currentUserService;
    private final TelematicsAutomationService telematicsAutomationService;
    private final TransactionTemplate transactionTemplate;
    private final Clock clock;

    private final ConcurrentHashMap<Long, SimulationSession> sessions = new ConcurrentHashMap<>();

    @Getter
    @Setter
    public static class SimulationSession {
        private final Long driverId;
        private final Long companyId;
        private final List<CoordinatePoint> points;
        private final List<CoordinatePoint> stopPoints;
        private final Set<Integer> pausedStopIndices = new HashSet<>();
        private final Set<Long> awaitingDeliveryShipmentIds = new LinkedHashSet<>();
        private final Set<Long> handledArrivalShipmentIds = new HashSet<>();
        private String pausedAtStopLabel;
        private int pauseTicksRemaining = 0;
        private int currentIndex;
        private SimulatorState state;
        private double speedKmh;

        public SimulationSession(
                Long driverId,
                Long companyId,
                List<CoordinatePoint> points,
                List<CoordinatePoint> stopPoints,
                double speedKmh
        ) {
            this.driverId = driverId;
            this.companyId = companyId;
            this.points = List.copyOf(points);
            this.stopPoints = stopPoints != null ? List.copyOf(stopPoints) : List.of();
            this.currentIndex = 0;
            this.state = SimulatorState.RUNNING;
            this.speedKmh = speedKmh;
        }
    }

    /**
     * Sürücünün hazırda aktiv (IDLE və COMPLETED olmayan) demo simulyasiya sessiyasının olub-olmadığını yoxlayır.
     */
    public boolean hasActiveSession(Long driverId, Long companyId) {
        if (driverId == null || companyId == null) {
            return false;
        }
        SimulationSession session = sessions.get(driverId);
        if (session == null || !companyId.equals(session.getCompanyId())) {
            return false;
        }
        synchronized (session) {
            SimulatorState st = session.getState();
            return st != SimulatorState.IDLE && st != SimulatorState.COMPLETED;
        }
    }

    @Transactional(readOnly = true)
    public SimulatorStatusDto start(SimulatorStartRequestDto request) {
        Driver driver = resolveCurrentDriver();
        if (Boolean.TRUE.equals(driver.getIsResting())) {
            throw new ResourceConflictException(
                    "Sürücü hazırda AETR istirahət rejimindədir. Simulyasiyanı başlatmaq üçün əvvəlcə istirahəti bitirin."
            );
        }

        List<CoordinatePoint> incomingPoints = new ArrayList<>(request.getPoints());
        List<CoordinatePoint> incomingStopPoints = request.getStopPoints() != null
                ? new ArrayList<>(request.getStopPoints())
                : List.of();
        double speedKmh = (request.getSpeedKmh() != null && request.getSpeedKmh() > 0.0)
                ? request.getSpeedKmh()
                : DEFAULT_SPEED_KMH;

        SimulationSession activeSession = sessions.compute(driver.getId(), (key, existing) -> {
            if (existing != null
                    && existing.getCompanyId().equals(driver.getCompany().getId())
                    && existing.getState() == SimulatorState.PAUSED
                    && existing.getCurrentIndex() < existing.getPoints().size()
                    && pointsEqual(existing.getPoints(), incomingPoints)) {
                synchronized (existing) {
                    existing.setSpeedKmh(speedKmh);
                    existing.setState(SimulatorState.RUNNING);
                }
                return existing;
            }
            return new SimulationSession(
                    driver.getId(),
                    driver.getCompany().getId(),
                    incomingPoints,
                    incomingStopPoints,
                    speedKmh
            );
        });

        return toStatusDto(driver, activeSession);
    }

    @Transactional(readOnly = true)
    public SimulatorStatusDto pause() {
        Driver driver = resolveCurrentDriver();
        SimulationSession session = sessions.get(driver.getId());
        if (session != null && session.getCompanyId().equals(driver.getCompany().getId())) {
            synchronized (session) {
                if (session.getState() == SimulatorState.RUNNING
                        || session.getState() == SimulatorState.AUTO_PAUSED_BY_REST
                        || session.getState() == SimulatorState.PAUSED_AT_STOP) {
                    session.setState(SimulatorState.PAUSED);
                }
            }
        }
        return toStatusDto(driver, session);
    }

    @Transactional(readOnly = true)
    public SimulatorStatusDto resume() {
        Driver driver = resolveCurrentDriver();
        if (Boolean.TRUE.equals(driver.getIsResting())) {
            throw new ResourceConflictException(
                    "Sürücü hazırda AETR istirahət rejimindədir. Simulyasiyanı davam etdirmək üçün əvvəlcə istirahəti bitirin."
            );
        }

        SimulationSession session = sessions.get(driver.getId());
        if (session == null || !session.getCompanyId().equals(driver.getCompany().getId())) {
            throw new IllegalStateException("Davam etdirmək üçün aktiv simulyasiya sessiyası tapılmadı.");
        }

        synchronized (session) {
            if (session.getState() == SimulatorState.PAUSED_AT_STOP) {
                // Manual "Davam Et (Ötür)": gözləyən yükləri təmizlə; handledArrivalShipmentIds qalır ki, yenidən ilişməsin
                session.getAwaitingDeliveryShipmentIds().clear();
                session.setPausedAtStopLabel(null);
                if (session.getCurrentIndex() >= session.getPoints().size()) {
                    session.setState(SimulatorState.COMPLETED);
                } else {
                    session.setState(SimulatorState.RUNNING);
                }
            } else if (session.getState() == SimulatorState.COMPLETED
                    || session.getCurrentIndex() >= session.getPoints().size()) {
                throw new IllegalStateException("Simulyasiya artıq son nöqtəyə çatıb. Yenidən başladın.");
            } else {
                session.setState(SimulatorState.RUNNING);
            }
        }

        return toStatusDto(driver, session);
    }

    @Transactional(readOnly = true)
    public SimulatorStatusDto reset() {
        Driver driver = resolveCurrentDriver();
        SimulationSession existing = sessions.get(driver.getId());
        if (existing != null && existing.getCompanyId().equals(driver.getCompany().getId())) {
            sessions.remove(driver.getId(), existing);
        }
        return toStatusDto(driver, null);
    }

    @Transactional(readOnly = true)
    public SimulatorStatusDto getStatus() {
        Driver driver = resolveCurrentDriver();
        SimulationSession session = sessions.get(driver.getId());
        if (session != null && !session.getCompanyId().equals(driver.getCompany().getId())) {
            session = null;
        }
        return toStatusDto(driver, session);
    }

    /**
     * Hər 2 saniyədən bir bütün aktiv sessiyaları irəlilədir, AETR istirahətini və təyinat dayanacağında boşaltma gözləməsini yoxlayır.
     */
    @Scheduled(fixedDelayString = "${app.demo-simulator.tick-interval-ms:2000}")
    public void tick() {
        if (sessions.isEmpty()) {
            return;
        }

        for (Map.Entry<Long, SimulationSession> entry : sessions.entrySet()) {
            SimulationSession session = entry.getValue();
            if (session == null) {
                continue;
            }
            SimulatorState st = session.getState();
            if (st != SimulatorState.RUNNING
                    && st != SimulatorState.AUTO_PAUSED_BY_REST
                    && st != SimulatorState.PAUSED_AT_STOP) {
                continue;
            }

            try {
                transactionTemplate.executeWithoutResult(status -> processSessionTick(session));
            } catch (Exception ex) {
                log.warn("Demo simulator tick failed for driverId={}: {}", session.getDriverId(), ex.getMessage());
            }
        }
    }

    /**
     * Testlər üçün yaddaşdakı bütün demo sessiyalarını təmizləyir.
     */
    public void clearAllSessions() {
        sessions.clear();
    }

    private void processSessionTick(SimulationSession session) {
        synchronized (session) {
            SimulatorState currentState = session.getState();
            if (currentState != SimulatorState.RUNNING
                    && currentState != SimulatorState.AUTO_PAUSED_BY_REST
                    && currentState != SimulatorState.PAUSED_AT_STOP) {
                return;
            }

            Driver driver = driverRepository
                    .findByIdAndCompanyId(session.getDriverId(), session.getCompanyId())
                    .orElse(null);

            if (driver == null) {
                sessions.remove(session.getDriverId(), session);
                return;
            }

            boolean resting = Boolean.TRUE.equals(driver.getIsResting());

            // 1) Təyinat dayanacağında boşaltma gözləyirsə (PAUSED_AT_STOP): yüklərin yekun statusa keçib-keçmədiyini yoxla
            if (session.getState() == SimulatorState.PAUSED_AT_STOP) {
                Set<Long> awaitingIds = session.getAwaitingDeliveryShipmentIds();
                if (!awaitingIds.isEmpty()) {
                    List<Shipment> found = shipmentRepository.findAllById(awaitingIds);
                    Set<Long> stillActiveIds = found.stream()
                            .filter(s -> s.getCompany() != null && session.getCompanyId().equals(s.getCompany().getId()))
                            .filter(s -> ShipmentStatus.ACTIVE.contains(s.getStatus()))
                            .map(Shipment::getId)
                            .collect(Collectors.toCollection(LinkedHashSet::new));
                    awaitingIds.retainAll(stillActiveIds);
                }

                if (!awaitingIds.isEmpty()) {
                    // Hələ boşaltma/çatdırılma təsdiqlənməyib -> yerində dayanıb gözlə (sürət 0.0)
                    driver.setCurrentSpeedKmh(0.0);
                    driver.setLastLocationUpdatedAt(LocalDateTime.now(clock));
                    driverRepository.save(driver);
                    return;
                }

                // Gözləyən bütün yüklər artıq yekun statusa (COMPLETED / CANCELLED / FAILED) keçib -> avtomatik davam et!
                session.setPausedAtStopLabel(null);
                if (session.getCurrentIndex() >= session.getPoints().size()) {
                    session.setState(SimulatorState.COMPLETED);
                    return;
                }
                if (resting) {
                    session.setState(SimulatorState.AUTO_PAUSED_BY_REST);
                    return;
                }
                session.setState(SimulatorState.RUNNING);
            }

            // 2) Sürücü istirahətə keçibsə -> currentIndex-i qoruyaraq AUTO_PAUSED_BY_REST et
            if (session.getState() == SimulatorState.RUNNING && resting) {
                session.setState(SimulatorState.AUTO_PAUSED_BY_REST);
                return;
            }

            // 3) İstirahət səbəbilə fasilədədirsə -> istirahət bitən kimi avtomatik RUNNING-ə qayıt
            if (session.getState() == SimulatorState.AUTO_PAUSED_BY_REST) {
                if (resting) {
                    return;
                }
                session.setState(SimulatorState.RUNNING);
            }

            // 4) RUNNING vəziyyətində aralıq yükləmə pauzasını və ya növbəti nöqtəni tətbiq et
            if (session.getState() == SimulatorState.RUNNING) {
                if (session.getPauseTicksRemaining() > 0) {
                    session.setPauseTicksRemaining(session.getPauseTicksRemaining() - 1);
                    driver.setCurrentSpeedKmh(0.0);
                    driver.setLastLocationUpdatedAt(LocalDateTime.now(clock));
                    driverRepository.save(driver);
                    return;
                }

                int idx = session.getCurrentIndex();
                if (idx >= session.getPoints().size()) {
                    session.setState(SimulatorState.COMPLETED);
                    return;
                }

                Double prevLat = driver.getCurrentLatitude();
                Double prevLng = driver.getCurrentLongitude();

                CoordinatePoint nextPoint = session.getPoints().get(idx);
                driver.setCurrentLatitude(nextPoint.lat());
                driver.setCurrentLongitude(nextPoint.lng());
                driver.setCurrentSpeedKmh(session.getSpeedKmh());
                driver.setLastLocationUpdatedAt(LocalDateTime.now(clock));
                driverRepository.save(driver);

                // Vahid telematika avtomatlaşması (yola çıxış geofence-i + təyinata çatma geofence-i)
                TelematicsUpdateResult telematicsResult = telematicsAutomationService.processDriverLocationUpdate(
                        driver,
                        prevLat,
                        prevLng,
                        nextPoint.lat(),
                        nextPoint.lng(),
                        session.getSpeedKmh()
                );

                int nextIdx = idx + 1;
                session.setCurrentIndex(nextIdx);

                // Təyinat dayanacağına (DELIVERY) çatan yeni yük(lər) varsa -> PAUSED_AT_STOP vəziyyətində gözlə
                List<Long> newlyArrivedIds = telematicsResult.arrivedDeliveryShipmentIds().stream()
                        .filter(id -> !session.getHandledArrivalShipmentIds().contains(id))
                        .toList();

                if (!newlyArrivedIds.isEmpty()) {
                    session.getAwaitingDeliveryShipmentIds().addAll(newlyArrivedIds);
                    session.getHandledArrivalShipmentIds().addAll(newlyArrivedIds);
                    String stopLabel = telematicsResult.arrivedDeliveryLabels().stream()
                            .filter(lbl -> lbl != null && !lbl.isBlank())
                            .distinct()
                            .collect(Collectors.joining(", "));
                    session.setPausedAtStopLabel(stopLabel.isBlank() ? "Təyinat məntəqəsi" : stopLabel);
                    session.setPauseTicksRemaining(0);
                    // Eyni dayanacaqda (handover) olan aralıq PICKUP nöqtəsini işarələ ki, boşaltmadan sonra yolda əlavə pauza yaranmasın
                    for (int sIdx = 0; sIdx < session.getStopPoints().size(); sIdx++) {
                        CoordinatePoint stopPt = session.getStopPoints().get(sIdx);
                        double distToStopKm = TelematicsAutomationService.distancePointToSegmentKm(
                                prevLat, prevLng, nextPoint.lat(), nextPoint.lng(),
                                stopPt.lat(), stopPt.lng()
                        );
                        if (distToStopKm <= TelematicsAutomationService.PICKUP_GEOFENCE_RADIUS_KM) {
                            session.getPausedStopIndices().add(sIdx);
                        }
                    }
                    session.setState(SimulatorState.PAUSED_AT_STOP);

                    driver.setCurrentSpeedKmh(0.0);
                    driver.setLastLocationUpdatedAt(LocalDateTime.now(clock));
                    driverRepository.save(driver);
                    return;
                }

                if (nextIdx >= session.getPoints().size()) {
                    session.setState(SimulatorState.COMPLETED);
                } else if (!session.getStopPoints().isEmpty()) {
                    // Aralıq yükləmə (PICKUP) dayanacağı üçün qısa 2 tick (4 san) pauza
                    for (int sIdx = 0; sIdx < session.getStopPoints().size(); sIdx++) {
                        if (session.getPausedStopIndices().contains(sIdx)) {
                            continue;
                        }
                        CoordinatePoint stopPt = session.getStopPoints().get(sIdx);
                        double distToStopKm = TelematicsAutomationService.distancePointToSegmentKm(
                                prevLat, prevLng, nextPoint.lat(), nextPoint.lng(),
                                stopPt.lat(), stopPt.lng()
                        );
                        if (distToStopKm <= TelematicsAutomationService.DESTINATION_GEOFENCE_RADIUS_KM) {
                            session.getPausedStopIndices().add(sIdx);
                            session.setPauseTicksRemaining(INTERMEDIATE_STOP_PAUSE_TICKS);
                            break;
                        }
                    }
                }
            }
        }
    }

    private Driver resolveCurrentDriver() {
        User currentUser = currentUserService.getCurrentUser();
        if (currentUser.getRole() != Role.DRIVER) {
            throw new AccessDeniedException("Demo simulyator yalnız Sürücü (DRIVER) hesabı üçün icazəlidir.");
        }
        Long companyId = currentUserService.getCurrentCompanyId();
        return driverRepository.findByUserIdAndCompanyId(currentUser.getId(), companyId)
                .or(() -> driverRepository.findByEmailAndCompanyId(currentUser.getEmail(), companyId))
                .orElseThrow(() -> new NoSuchElementException(
                        "Bu hesaba bağlı sürücü profili tapılmadı: " + currentUser.getEmail()
                ));
    }

    private SimulatorStatusDto toStatusDto(Driver driver, SimulationSession session) {
        boolean resting = Boolean.TRUE.equals(driver.getIsResting());
        if (session == null) {
            return SimulatorStatusDto.builder()
                    .enabled(true)
                    .driverId(driver.getId())
                    .state(SimulatorState.IDLE)
                    .currentIndex(0)
                    .totalPoints(0)
                    .driverResting(resting)
                    .currentLatitude(driver.getCurrentLatitude())
                    .currentLongitude(driver.getCurrentLongitude())
                    .currentSpeedKmh(driver.getCurrentSpeedKmh())
                    .lastLocationUpdatedAt(driver.getLastLocationUpdatedAt())
                    .awaitingDeliveryShipmentIds(List.of())
                    .pausedAtStopLabel(null)
                    .build();
        }

        SimulatorState effectiveState;
        int currentIndex;
        int totalPoints;
        List<Long> awaitingIds;
        String pausedLabel;
        synchronized (session) {
            effectiveState = session.getState();
            currentIndex = session.getCurrentIndex();
            totalPoints = session.getPoints().size();
            awaitingIds = List.copyOf(session.getAwaitingDeliveryShipmentIds());
            pausedLabel = session.getPausedAtStopLabel();
        }

        return SimulatorStatusDto.builder()
                .enabled(true)
                .driverId(driver.getId())
                .state(effectiveState)
                .currentIndex(currentIndex)
                .totalPoints(totalPoints)
                .driverResting(resting)
                .currentLatitude(driver.getCurrentLatitude())
                .currentLongitude(driver.getCurrentLongitude())
                .currentSpeedKmh(driver.getCurrentSpeedKmh())
                .lastLocationUpdatedAt(driver.getLastLocationUpdatedAt())
                .awaitingDeliveryShipmentIds(awaitingIds)
                .pausedAtStopLabel(pausedLabel)
                .build();
    }

    private boolean pointsEqual(List<CoordinatePoint> a, List<CoordinatePoint> b) {
        if (a.size() != b.size()) {
            return false;
        }
        for (int i = 0; i < a.size(); i++) {
            CoordinatePoint p1 = a.get(i);
            CoordinatePoint p2 = b.get(i);
            if (Math.abs(p1.lat() - p2.lat()) > COORD_EPSILON
                    || Math.abs(p1.lng() - p2.lng()) > COORD_EPSILON) {
                return false;
            }
        }
        return true;
    }
}
