package com.logistics.crm.service;

import com.logistics.crm.dto.dispatch.OptimizedRouteResponseDto;
import com.logistics.crm.dto.dispatch.SuggestedDriverDto;
import com.logistics.crm.dto.tachograph.TachographStatusDto;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.CompanySettings;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.entity.User;
import com.logistics.crm.enums.Priority;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.enums.TachographWarningLevel;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.util.DistanceCalculatorUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalTime;
import java.util.*;

@Service
@RequiredArgsConstructor
public class DispatchOptimizationService {

    private static final double AVERAGE_COMMERCIAL_SPEED_KMH = 50.0;
    private static final int HANDLING_MINUTES_PER_STOP = 10;

    private final ShipmentRepository shipmentRepository;
    private final DriverRepository driverRepository;
    private final CurrentUserService currentUserService;
    private final CompanySettingsService companySettingsService;
    private final ShipmentService shipmentService;
    private final TachographService tachographService;
    private final Clock clock;

    @Transactional(readOnly = true)
    public List<SuggestedDriverDto> suggestDriversForShipment(Long shipmentId) {
        Long companyId = currentUserService.getCurrentCompanyId();

        Shipment shipment = shipmentRepository.findByIdAndCompanyId(shipmentId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə yük tapılmadı: " + shipmentId));

        List<Driver> drivers = driverRepository.findByCompanyId(companyId);
        List<Shipment> activeCompanyShipments = shipmentRepository
                .findByCompanyIdAndDriverIsNotNullAndStatusIn(companyId, ShipmentStatus.ACTIVE);

        Map<Long, Double> activeWeightByDriver = new HashMap<>();
        Map<Long, Double> activeVolumeByDriver = new HashMap<>();
        Map<Long, Integer> activePalletsByDriver = new HashMap<>();
        Map<Long, Long> activeCountByDriver = new HashMap<>();
        Set<Long> driversCarryingFood = new HashSet<>();
        Set<Long> driversCarryingHazmat = new HashSet<>();

        for (Shipment active : activeCompanyShipments) {
            Long dId = active.getDriver().getId();
            double w = active.getWeight() != null ? active.getWeight() : 0.0;
            double vol = active.getVolumeM3() != null ? active.getVolumeM3() : 0.0;
            int pal = active.getPalletCount() != null ? active.getPalletCount() : 0;
            activeWeightByDriver.merge(dId, w, Double::sum);
            activeVolumeByDriver.merge(dId, vol, Double::sum);
            activePalletsByDriver.merge(dId, pal, Integer::sum);
            activeCountByDriver.merge(dId, 1L, Long::sum);
            if (Boolean.TRUE.equals(active.getIsFoodGrade())) {
                driversCarryingFood.add(dId);
            }
            if (Boolean.TRUE.equals(active.getIsHazmat())) {
                driversCarryingHazmat.add(dId);
            }
        }

        LocalTime now = LocalTime.now(clock);
        double shipmentWeight = shipment.getWeight() != null ? shipment.getWeight() : 0.0;
        double shipmentVolume = shipment.getVolumeM3() != null ? shipment.getVolumeM3() : 0.0;
        int shipmentPallets = shipment.getPalletCount() != null ? shipment.getPalletCount() : 0;
        boolean reqReefer = Boolean.TRUE.equals(shipment.getRequiresRefrigeration());
        boolean isHazmat = Boolean.TRUE.equals(shipment.getIsHazmat());
        boolean isFoodGrade = Boolean.TRUE.equals(shipment.getIsFoodGrade());

        List<SuggestedDriverDto> suggestions = new ArrayList<>();
        for (Driver driver : drivers) {
            double activeWeight = round2(activeWeightByDriver.getOrDefault(driver.getId(), 0.0));
            double activeVolume = round2(activeVolumeByDriver.getOrDefault(driver.getId(), 0.0));
            int activePallets = activePalletsByDriver.getOrDefault(driver.getId(), 0);
            long activeCount = activeCountByDriver.getOrDefault(driver.getId(), 0L);

            Double maxCap = driver.getMaxCapacity();
            Double remainingCapacity = (maxCap != null) ? round2(Math.max(0.0, maxCap - activeWeight)) : null;

            Double maxVol = driver.getMaxVolumeM3();
            Double remainingVolumeM3 = (maxVol != null) ? round2(Math.max(0.0, maxVol - activeVolume)) : null;

            Integer maxPal = driver.getMaxPalletCount();
            Integer remainingPallets = (maxPal != null) ? Math.max(0, maxPal - activePallets) : null;

            List<String> reasons = new ArrayList<>();

            if (Boolean.TRUE.equals(driver.getIsResting())) {
                reasons.add("Sürücü hazırda məcburi istirahətdədir (Taxoqraf)");
            }

            if (driver.getShiftStart() != null && driver.getShiftEnd() != null) {
                if (!shipmentService.isWithinShift(now, driver.getShiftStart(), driver.getShiftEnd())) {
                    reasons.add("Sürücü hazırda növbədə deyil (" + driver.getShiftStart() + " - " + driver.getShiftEnd() + ")");
                }
            }

            if (maxCap != null && (activeWeight + shipmentWeight) > maxCap) {
                reasons.add("Avtomobilin boş tutumu çatmır (Boş: " + remainingCapacity + " kq, Yük: " + round2(shipmentWeight) + " kq)");
            }

            if (shipmentVolume > 0 && maxVol != null && (activeVolume + shipmentVolume) > maxVol) {
                reasons.add("Avtomobilin boş həcm tutumu çatmır (Boş: " + remainingVolumeM3 + " m³, Yük: " + round2(shipmentVolume) + " m³)");
            }

            if (shipmentPallets > 0 && maxPal != null && (activePallets + shipmentPallets) > maxPal) {
                reasons.add("Avtomobilin boş palet tutumu çatmır (Boş: " + remainingPallets + " palet, Yük: " + shipmentPallets + " palet)");
            }

            if (reqReefer && !Boolean.TRUE.equals(driver.getHasRefrigeration())) {
                reasons.add("Soyuduculu (Reefer) nəqliyyat vasitəsi tələb olunur");
            }

            if (isHazmat && !Boolean.TRUE.equals(driver.getAdrCertified())) {
                reasons.add("Sürücünün ADR (təhlükəli yük) sertifikatı yoxdur");
            }

            if ((isHazmat && driversCarryingFood.contains(driver.getId()))
                    || (isFoodGrade && driversCarryingHazmat.contains(driver.getId()))) {
                reasons.add("Təhlükəli yük (ADR) qida məhsulları ilə eyni nəqliyyat vasitəsində daşına bilməz");
            }

            TachographStatusDto aetr = tachographService.evaluateDriverAetrStatus(driver, companyId);
            if (aetr.getWarningLevel() == TachographWarningLevel.VIOLATION) {
                reasons.add(aetr.getWarningMessage());
            }

            boolean eligible = reasons.isEmpty();
            int score = eligible ? calculateDriverScore(maxCap, remainingCapacity, shipmentWeight, activeCount, aetr.getWarningLevel()) : 0;

            suggestions.add(SuggestedDriverDto.builder()
                    .driverId(driver.getId())
                    .fullName(driver.getFirstName() + " " + driver.getLastName())
                    .phone(driver.getPhone())
                    .vehiclePlate(driver.getVehiclePlate())
                    .maxCapacity(maxCap)
                    .activeWeight(activeWeight)
                    .remainingCapacity(remainingCapacity)
                    .maxVolumeM3(maxVol)
                    .activeVolumeM3(activeVolume)
                    .remainingVolumeM3(remainingVolumeM3)
                    .maxPalletCount(maxPal)
                    .activePallets(activePallets)
                    .remainingPallets(remainingPallets)
                    .hasRefrigeration(Boolean.TRUE.equals(driver.getHasRefrigeration()))
                    .adrCertified(Boolean.TRUE.equals(driver.getAdrCertified()))
                    .activeShipmentsCount(activeCount)
                    .isResting(driver.getIsResting())
                    .shiftStart(driver.getShiftStart())
                    .shiftEnd(driver.getShiftEnd())
                    .eligible(eligible)
                    .score(score)
                    .aetrWarningLevel(aetr.getWarningLevel().name())
                    .remainingDailyDrivingMinutes(aetr.getRemainingDailyMinutes())
                    .ineligibilityReasons(reasons)
                    .build());
        }

        suggestions.sort(Comparator
                .comparing(SuggestedDriverDto::isEligible).reversed()
                .thenComparing(Comparator.comparingInt(SuggestedDriverDto::getScore).reversed())
                .thenComparingLong(SuggestedDriverDto::getActiveShipmentsCount)
                .thenComparing(SuggestedDriverDto::getRemainingCapacity, Comparator.nullsLast(Comparator.reverseOrder()))
        );

        return suggestions;
    }

    @Transactional(readOnly = true)
    public OptimizedRouteResponseDto getOptimizedRouteForDriver(Long driverId) {
        Company company = currentUserService.getCurrentCompany();
        Driver driver = driverRepository.findByIdAndCompanyId(driverId, company.getId())
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə sürücü tapılmadı: " + driverId));
        return buildOptimizedRoute(driver, company);
    }

    @Transactional(readOnly = true)
    public OptimizedRouteResponseDto getMyOptimizedRoute() {
        User currentUser = currentUserService.getCurrentUser();
        Company company = currentUserService.getCurrentCompany();
        Driver driver = driverRepository.findByUserIdAndCompanyId(currentUser.getId(), company.getId())
                .or(() -> driverRepository.findByEmailAndCompanyId(currentUser.getEmail(), company.getId()))
                .orElseThrow(() -> new NoSuchElementException("Cari istifadəçiyə bağlı sürücü profili tapılmadı: " + currentUser.getEmail()));
        return buildOptimizedRoute(driver, company);
    }

    private OptimizedRouteResponseDto buildOptimizedRoute(Driver driver, Company company) {
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        double whLat = settings.getWarehouseLatitude();
        double whLon = settings.getWarehouseLongitude();
        double roadFactor = settings.getRoadFactor().doubleValue();

        List<Shipment> activeShipments = shipmentRepository.findByDriverIdAndCompanyIdAndStatusIn(
                driver.getId(),
                company.getId(),
                new ArrayList<>(ShipmentStatus.ACTIVE)
        );

        List<Shipment> routable = new ArrayList<>();
        List<OptimizedRouteResponseDto.UnroutableShipmentDto> unroutable = new ArrayList<>();

        for (Shipment s : activeShipments) {
            if (s.getLatitude() == null || s.getLongitude() == null) {
                unroutable.add(OptimizedRouteResponseDto.UnroutableShipmentDto.builder()
                        .shipmentId(s.getId())
                        .trackingNumber(s.getTrackingNumber())
                        .destination(s.getDestination())
                        .priority(s.getPriority() != null ? s.getPriority().name() : Priority.NORMAL.name())
                        .status(s.getStatus().name())
                        .reason("Koordinat (latitude/longitude) qeyd edilməyib")
                        .build());
            } else {
                routable.add(s);
            }
        }

        List<Shipment> ordered = optimizeOrder(routable, whLat, whLon, roadFactor, LocalTime.now(clock));

        List<OptimizedRouteResponseDto.RouteStopDto> stops = new ArrayList<>();
        double prevLat = whLat;
        double prevLon = whLon;
        double cumulativeKm = 0.0;

        for (int i = 0; i < ordered.size(); i++) {
            Shipment s = ordered.get(i);
            double legKm = calculateRoadDistanceKm(prevLat, prevLon, s.getLatitude(), s.getLongitude(), roadFactor);
            cumulativeKm = round2(cumulativeKm + legKm);

            Priority prio = s.getPriority() != null ? s.getPriority() : Priority.NORMAL;
            stops.add(OptimizedRouteResponseDto.RouteStopDto.builder()
                    .stopOrder(i + 1)
                    .shipmentId(s.getId())
                    .trackingNumber(s.getTrackingNumber())
                    .status(s.getStatus().name())
                    .statusDisplayName(s.getStatus().getDisplayName())
                    .priority(prio.name())
                    .priorityDisplayName(prio.getDisplayName())
                    .destination(s.getDestination())
                    .customerCompanyName(s.getCustomer() != null ? s.getCustomer().getCompanyName() : null)
                    .weight(s.getWeight())
                    .latitude(s.getLatitude())
                    .longitude(s.getLongitude())
                    .timeWindowStart(s.getTimeWindowStart())
                    .timeWindowEnd(s.getTimeWindowEnd())
                    .legDistanceKm(legKm)
                    .cumulativeDistanceKm(cumulativeKm)
                    .build());

            prevLat = s.getLatitude();
            prevLon = s.getLongitude();
        }

        int travelMinutes = (int) Math.ceil((cumulativeKm / AVERAGE_COMMERCIAL_SPEED_KMH) * 60.0);
        int estimatedTotalMinutes = stops.isEmpty() ? 0 : travelMinutes + (stops.size() * HANDLING_MINUTES_PER_STOP);

        return OptimizedRouteResponseDto.builder()
                .driverId(driver.getId())
                .driverFullName(driver.getFirstName() + " " + driver.getLastName())
                .vehiclePlate(driver.getVehiclePlate())
                .resting(Boolean.TRUE.equals(driver.getIsResting()))
                .startWarehouse(OptimizedRouteResponseDto.WarehousePointDto.builder()
                        .name(settings.getWarehouseName())
                        .latitude(whLat)
                        .longitude(whLon)
                        .build())
                .roadFactor(settings.getRoadFactor())
                .totalStops(stops.size())
                .totalRouteDistanceKm(cumulativeKm)
                .estimatedTotalMinutes(estimatedTotalMinutes)
                .stops(stops)
                .unroutableShipments(unroutable)
                .build();
    }

    private List<Shipment> optimizeOrder(
            List<Shipment> shipments,
            double startLat,
            double startLon,
            double roadFactor,
            LocalTime now
    ) {
        if (shipments.size() <= 1) {
            return new ArrayList<>(shipments);
        }

        List<Shipment> remaining = new ArrayList<>(shipments);
        List<Shipment> route = new ArrayList<>(shipments.size());

        double curLat = startLat;
        double curLon = startLon;

        while (!remaining.isEmpty()) {
            Shipment best = null;
            double bestCost = Double.MAX_VALUE;

            for (Shipment candidate : remaining) {
                double legKm = calculateRoadDistanceKm(curLat, curLon, candidate.getLatitude(), candidate.getLongitude(), roadFactor);
                double effectiveCost = computeStopSelectionCost(legKm, candidate, now);

                if (best == null || effectiveCost < bestCost
                        || (Double.compare(effectiveCost, bestCost) == 0 && priorityRank(candidate) > priorityRank(best))) {
                    best = candidate;
                    bestCost = effectiveCost;
                }
            }

            route.add(best);
            remaining.remove(best);
            curLat = best.getLatitude();
            curLon = best.getLongitude();
        }

        // 2-opt yaxşılaşdırması: prioritet və zaman pəncərəsi sırasını pozmadan ümumi məsafəni azaldır
        if (route.size() >= 4) {
            applySafeTwoOpt(route, startLat, startLon, roadFactor);
        }

        return route;
    }

    private double computeStopSelectionCost(double legKm, Shipment shipment, LocalTime now) {
        Priority prio = shipment.getPriority() != null ? shipment.getPriority() : Priority.NORMAL;
        double priorityFactor = switch (prio) {
            case URGENT -> 0.35;
            case HIGH -> 0.65;
            case NORMAL -> 1.00;
            case LOW -> 1.15;
        };

        double timeWindowFactor = 1.0;
        if (shipment.getTimeWindowEnd() != null) {
            long minutesUntilDeadline = Duration.between(now, shipment.getTimeWindowEnd()).toMinutes();
            if (minutesUntilDeadline <= 60) {
                timeWindowFactor = 0.45;
            } else if (minutesUntilDeadline <= 180) {
                timeWindowFactor = 0.75;
            } else {
                timeWindowFactor = 0.95;
            }
        }

        // Eyni nöqtədə (legKm == 0) olsa belə prioritet və zaman pəncərəsi fərqləndirsin
        double baseDistance = Math.max(legKm, 0.1);
        return baseDistance * priorityFactor * timeWindowFactor;
    }

    private void applySafeTwoOpt(List<Shipment> route, double startLat, double startLon, double roadFactor) {
        boolean improved = true;
        int n = route.size();
        while (improved) {
            improved = false;
            double currentTotal = totalRouteDistance(route, startLat, startLon, roadFactor);
            for (int i = 0; i < n - 1; i++) {
                for (int k = i + 1; k < n; k++) {
                    List<Shipment> candidate = new ArrayList<>(route);
                    Collections.reverse(candidate.subList(i, k + 1));

                    if (!preservesUrgencyOrder(route, candidate)) {
                        continue;
                    }
                    double candidateTotal = totalRouteDistance(candidate, startLat, startLon, roadFactor);
                    if (candidateTotal + 0.05 < currentTotal) {
                        route.clear();
                        route.addAll(candidate);
                        currentTotal = candidateTotal;
                        improved = true;
                    }
                }
            }
        }
    }

    private boolean preservesUrgencyOrder(List<Shipment> original, List<Shipment> candidate) {
        // URGENT/HIGH yüklərin və ya dar timeWindowEnd-li yüklərin sırasının geriyə düşməsinin qarşısını alır
        for (int i = 0; i < candidate.size() - 1; i++) {
            Shipment first = candidate.get(i);
            Shipment second = candidate.get(i + 1);
            if (priorityRank(second) > priorityRank(first) && priorityRank(second) >= 3) {
                return false;
            }
            if (first.getTimeWindowEnd() != null && second.getTimeWindowEnd() != null
                    && second.getTimeWindowEnd().isBefore(first.getTimeWindowEnd())) {
                return false;
            }
        }
        return true;
    }

    private int priorityRank(Shipment s) {
        Priority p = s.getPriority() != null ? s.getPriority() : Priority.NORMAL;
        return switch (p) {
            case URGENT -> 4;
            case HIGH -> 3;
            case NORMAL -> 2;
            case LOW -> 1;
        };
    }

    private double totalRouteDistance(List<Shipment> route, double startLat, double startLon, double roadFactor) {
        double total = 0.0;
        double prevLat = startLat;
        double prevLon = startLon;
        for (Shipment s : route) {
            total += calculateRoadDistanceKm(prevLat, prevLon, s.getLatitude(), s.getLongitude(), roadFactor);
            prevLat = s.getLatitude();
            prevLon = s.getLongitude();
        }
        return total;
    }

    private int calculateDriverScore(
            Double maxCap,
            Double remainingCapacity,
            double shipmentWeight,
            long activeCount,
            TachographWarningLevel warningLevel
    ) {
        int baseScore = 30;
        int capacityScore;
        if (maxCap != null && maxCap > 0 && remainingCapacity != null) {
            double freeRatioAfter = Math.max(0.0, (remainingCapacity - shipmentWeight) / maxCap);
            capacityScore = (int) Math.round(freeRatioAfter * 50.0);
        } else {
            capacityScore = 35;
        }
        int workloadScore = Math.max(0, 20 - (int) (activeCount * 5));
        int aetrPenalty = (warningLevel == TachographWarningLevel.WARNING) ? 15 : 0;
        return Math.min(100, Math.max(0, baseScore + capacityScore + workloadScore - aetrPenalty));
    }

    private double calculateRoadDistanceKm(double lat1, double lon1, double lat2, double lon2, double roadFactor) {
        double air = DistanceCalculatorUtil.calculateDistance(lat1, lon1, lat2, lon2);
        return round2(air * roadFactor);
    }

    private double round2(double value) {
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }
}
