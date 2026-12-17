package com.logistics.crm.service;

import com.logistics.crm.dto.trip.TripRequestDto;
import com.logistics.crm.dto.trip.TripResponseDto;
import com.logistics.crm.entity.*;
import com.logistics.crm.enums.CostAllocationMethod;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.enums.TripStatus;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.ShipmentHistoryRepository;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.repository.TripRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.*;

@Service
@RequiredArgsConstructor
public class TripService {

    private final TripRepository tripRepository;
    private final ShipmentRepository shipmentRepository;
    private final ShipmentHistoryRepository historyRepository;
    private final DriverRepository driverRepository;
    private final CurrentUserService currentUserService;
    private final CompanySettingsService companySettingsService;
    private final Clock clock;

    @Transactional(readOnly = true)
    public List<TripResponseDto> getTrips(TripStatus status, String search) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        String trimmedSearch = (search != null && !search.isBlank()) ? search.trim() : null;

        return tripRepository.searchByCompanyId(company.getId(), status, trimmedSearch)
                .stream()
                .map(t -> toDto(t, settings.getCurrency()))
                .toList();
    }

    @Transactional(readOnly = true)
    public TripResponseDto getTripById(Long id) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        Trip trip = findTripEntity(id, company.getId());
        return toDto(trip, settings.getCurrency());
    }

    @Transactional
    public TripResponseDto createTrip(TripRequestDto request) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);

        String title = resolveTitle(request.getTitle(), request.getCorridorName());
        String corridor = trimToNull(request.getCorridorName());
        Driver driver = resolveDriver(request.getDriverId(), company.getId());

        LocalDateTime now = LocalDateTime.now(clock);
        String tripNumber = generateUniqueTripNumber(company.getId(), now.getYear());

        Trip trip = Trip.builder()
                .company(company)
                .tripNumber(tripNumber)
                .title(title)
                .corridorName(corridor != null ? corridor : title)
                .driver(driver)
                .status(TripStatus.PLANNED)
                .plannedDepartureAt(request.getPlannedDepartureAt())
                .allocationMethod(request.getAllocationMethod() != null
                        ? request.getAllocationMethod()
                        : CostAllocationMethod.BY_WEIGHT)
                .tripCarrierCost(toMoney(request.getTripCarrierCost()))
                .tripFuelCost(toMoney(request.getTripFuelCost()))
                .tripTollAndOtherCost(toMoney(request.getTripTollAndOtherCost()))
                .notes(trimToNull(request.getNotes()))
                .build();

        Trip saved = tripRepository.save(trip);
        return toDto(saved, settings.getCurrency());
    }

    @Transactional
    public TripResponseDto updateTrip(Long id, TripRequestDto request) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        Trip trip = findTripEntity(id, company.getId());

        String title = resolveTitle(request.getTitle(), request.getCorridorName());
        String corridor = trimToNull(request.getCorridorName());
        Driver newDriver = resolveDriver(request.getDriverId(), company.getId());

        List<Shipment> attachedShipments = shipmentRepository.findByTripIdAndCompanyIdOrderByIdAsc(trip.getId(), company.getId());
        if (newDriver != null && !attachedShipments.isEmpty()) {
            validateConsolidation(company.getId(), newDriver, attachedShipments);
        }

        trip.setTitle(title);
        trip.setCorridorName(corridor != null ? corridor : title);
        trip.setDriver(newDriver);
        trip.setPlannedDepartureAt(request.getPlannedDepartureAt());
        if (request.getAllocationMethod() != null) {
            trip.setAllocationMethod(request.getAllocationMethod());
        }
        if (request.getTripCarrierCost() != null) {
            trip.setTripCarrierCost(toMoney(request.getTripCarrierCost()));
        }
        if (request.getTripFuelCost() != null) {
            trip.setTripFuelCost(toMoney(request.getTripFuelCost()));
        }
        if (request.getTripTollAndOtherCost() != null) {
            trip.setTripTollAndOtherCost(toMoney(request.getTripTollAndOtherCost()));
        }
        trip.setNotes(trimToNull(request.getNotes()));

        Trip saved = tripRepository.save(trip);

        // Yeni sürücü təyin edilibsə və reysdə sürücüsü boş olan yüklər varsa, avtomatik bağla
        if (newDriver != null && !attachedShipments.isEmpty()) {
            assignTripDriverToUnassignedShipments(saved, newDriver, attachedShipments);
        }

        return toDto(saved, settings.getCurrency());
    }

    @Transactional
    public void deleteTrip(Long id) {
        Long companyId = currentUserService.getCurrentCompanyId();
        Trip trip = findTripEntity(id, companyId);

        List<Shipment> attached = shipmentRepository.findByTripIdAndCompanyIdOrderByIdAsc(trip.getId(), companyId);
        for (Shipment s : attached) {
            s.setTrip(null);
        }
        if (!attached.isEmpty()) {
            shipmentRepository.saveAll(attached);
        }
        tripRepository.delete(trip);
    }

    @Transactional
    public TripResponseDto addShipmentsToTrip(Long tripId, List<Long> shipmentIds) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        Trip trip = findTripEntity(tripId, company.getId());

        if (trip.getStatus() == TripStatus.COMPLETED || trip.getStatus() == TripStatus.CANCELLED) {
            throw new IllegalStateException("Tamamlanmış və ya ləğv edilmiş reysə yeni yük əlavə edilə bilməz!");
        }

        LinkedHashSet<Long> uniqueIds = new LinkedHashSet<>(shipmentIds);
        List<Shipment> requested = shipmentRepository.findByIdInAndCompanyId(uniqueIds, company.getId());
        if (requested.size() != uniqueIds.size()) {
            throw new NoSuchElementException("Göndərilən yük ID-lərindən biri tapılmadı və ya sizin şirkətə aid deyil!");
        }

        List<Shipment> existing = shipmentRepository.findByTripIdAndCompanyIdOrderByIdAsc(trip.getId(), company.getId());
        Map<Long, Shipment> combinedMap = new LinkedHashMap<>();
        for (Shipment s : existing) {
            combinedMap.put(s.getId(), s);
        }

        for (Shipment candidate : requested) {
            if (candidate.getTrip() != null && !candidate.getTrip().getId().equals(trip.getId())) {
                throw new IllegalStateException("Yük artıq başqa reysə bağlıdır: "
                        + candidate.getTrackingNumber() + " (Reys: " + candidate.getTrip().getTripNumber() + ")");
            }
            if (candidate.getStatus() == ShipmentStatus.COMPLETED
                    || candidate.getStatus() == ShipmentStatus.CANCELLED
                    || candidate.getStatus() == ShipmentStatus.REJECTED) {
                throw new IllegalStateException("Yalnız aktiv və ya gözləmədə olan yüklər reysə əlavə edilə bilər: "
                        + candidate.getTrackingNumber());
            }
            combinedMap.put(candidate.getId(), candidate);
        }

        List<Shipment> combinedList = new ArrayList<>(combinedMap.values());
        validateConsolidation(company.getId(), trip.getDriver(), combinedList);

        LocalDateTime now = LocalDateTime.now(clock);
        List<Shipment> toSave = new ArrayList<>();
        for (Shipment candidate : requested) {
            boolean newlyAdded = candidate.getTrip() == null;
            candidate.setTrip(trip);

            if (trip.getDriver() != null && candidate.getDriver() == null) {
                candidate.setDriver(trip.getDriver());
                if (candidate.getStatus() == ShipmentStatus.PENDING) {
                    candidate.setStatus(ShipmentStatus.SCHEDULED);
                }
                historyRepository.save(ShipmentHistory.builder()
                        .shipment(candidate)
                        .status(candidate.getStatus())
                        .description("Reys konsolidasiyası (" + trip.getTripNumber() + "): Sürücü təyin edildi — "
                                + trip.getDriver().getFirstName() + " " + trip.getDriver().getLastName())
                        .timestamp(now)
                        .build());
            } else if (newlyAdded) {
                historyRepository.save(ShipmentHistory.builder()
                        .shipment(candidate)
                        .status(candidate.getStatus())
                        .description("Yük LTL reysinə konsolidasiya edildi: " + trip.getTripNumber())
                        .timestamp(now)
                        .build());
            }
            toSave.add(candidate);
        }
        shipmentRepository.saveAll(toSave);

        return toDto(trip, settings.getCurrency());
    }

    @Transactional
    public TripResponseDto removeShipmentFromTrip(Long tripId, Long shipmentId) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        Trip trip = findTripEntity(tripId, company.getId());

        Shipment shipment = shipmentRepository.findByIdAndCompanyId(shipmentId, company.getId())
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə yük tapılmadı: " + shipmentId));

        if (shipment.getTrip() == null || !shipment.getTrip().getId().equals(trip.getId())) {
            throw new IllegalStateException("Bu yük göstərilən reysə aid deyil!");
        }

        shipment.setTrip(null);
        shipmentRepository.save(shipment);

        historyRepository.save(ShipmentHistory.builder()
                .shipment(shipment)
                .status(shipment.getStatus())
                .description("Yük reysdən ayrıldı: " + trip.getTripNumber())
                .timestamp(LocalDateTime.now(clock))
                .build());

        return toDto(trip, settings.getCurrency());
    }

    @Transactional
    public TripResponseDto distributeCosts(Long tripId, CostAllocationMethod overrideMethod) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        Trip trip = findTripEntity(tripId, company.getId());

        List<Shipment> shipments = shipmentRepository.findByTripIdAndCompanyIdOrderByIdAsc(trip.getId(), company.getId());
        if (shipments.isEmpty()) {
            throw new IllegalStateException("Xərc bölüşdürmək üçün reysdə ən azı bir yük olmalıdır!");
        }

        CostAllocationMethod method = overrideMethod != null
                ? overrideMethod
                : (trip.getAllocationMethod() != null ? trip.getAllocationMethod() : CostAllocationMethod.BY_WEIGHT);

        if (overrideMethod != null && overrideMethod != trip.getAllocationMethod()) {
            trip.setAllocationMethod(overrideMethod);
            tripRepository.save(trip);
        }

        double[] shares = computeAllocationShares(shipments, method);

        BigDecimal[] carrierShares = allocateAmount(toMoney(trip.getTripCarrierCost()), shares);
        BigDecimal[] fuelShares = allocateAmount(toMoney(trip.getTripFuelCost()), shares);
        BigDecimal[] tollShares = allocateAmount(toMoney(trip.getTripTollAndOtherCost()), shares);

        LocalDateTime now = LocalDateTime.now(clock);
        String currency = settings.getCurrency();

        for (int i = 0; i < shipments.size(); i++) {
            Shipment s = shipments.get(i);
            s.setCarrierCost(carrierShares[i]);
            s.setActualFuelCost(fuelShares[i]);
            s.setTollAndOtherCost(tollShares[i]);

            BigDecimal totalAllocated = carrierShares[i].add(fuelShares[i]).add(tollShares[i])
                    .setScale(2, RoundingMode.HALF_UP);

            historyRepository.save(ShipmentHistory.builder()
                    .shipment(s)
                    .status(s.getStatus())
                    .description("SAP TM Xərc Bölüşdürülməsi (" + trip.getTripNumber() + ", "
                            + method.getDisplayName() + "): Daxili xərc = " + totalAllocated + " " + currency)
                    .timestamp(now)
                    .build());
        }
        shipmentRepository.saveAll(shipments);

        return toDto(trip, currency);
    }

    @Transactional
    public TripResponseDto updateTripStatus(Long tripId, TripStatus newStatus) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        Trip trip = findTripEntity(tripId, company.getId());

        LocalDateTime now = LocalDateTime.now(clock);
        trip.setStatus(newStatus);
        if (newStatus == TripStatus.IN_TRANSIT && trip.getStartedAt() == null) {
            trip.setStartedAt(now);
        } else if (newStatus == TripStatus.COMPLETED) {
            if (trip.getStartedAt() == null) {
                trip.setStartedAt(now);
            }
            trip.setCompletedAt(now);
        }

        Trip saved = tripRepository.save(trip);
        return toDto(saved, settings.getCurrency());
    }

    private void validateConsolidation(Long companyId, Driver driver, List<Shipment> tripShipments) {
        boolean hasHazmat = false;
        boolean hasFoodGrade = false;
        boolean requiresReefer = false;
        double tripWeight = 0.0;
        double tripVolume = 0.0;
        int tripPallets = 0;
        Set<Long> tripShipmentIds = new HashSet<>();

        for (Shipment s : tripShipments) {
            tripShipmentIds.add(s.getId());
            if (Boolean.TRUE.equals(s.getIsHazmat())) hasHazmat = true;
            if (Boolean.TRUE.equals(s.getIsFoodGrade())) hasFoodGrade = true;
            if (Boolean.TRUE.equals(s.getRequiresRefrigeration())) requiresReefer = true;
            tripWeight += (s.getWeight() != null ? s.getWeight() : 0.0);
            tripVolume += (s.getVolumeM3() != null ? s.getVolumeM3() : 0.0);
            tripPallets += (s.getPalletCount() != null ? s.getPalletCount() : 0);
        }

        // 1. ADR + Qida toqquşması (sürücü təyin olunmasa belə eyni reysdə qadağandır)
        if (hasHazmat && hasFoodGrade) {
            throw new IllegalStateException(
                    "Təhlükəli yük (ADR) qida məhsulları ilə eyni nəqliyyat vasitəsində daşına bilməz!"
            );
        }

        if (driver == null) {
            return;
        }

        // 2. Avadanlıq və sertifikat uyğunluğu
        if (requiresReefer && !Boolean.TRUE.equals(driver.getHasRefrigeration())) {
            throw new IllegalStateException("Soyuduculu (Reefer) nəqliyyat vasitəsi tələb olunur!");
        }
        if (hasHazmat && !Boolean.TRUE.equals(driver.getAdrCertified())) {
            throw new IllegalStateException("Sürücünün ADR (təhlükəli yük) sertifikatı yoxdur!");
        }

        // 3. Sürücünün bu reysdən kənar aktiv yüklərini də nəzərə al
        List<Shipment> driverActive = shipmentRepository.findByDriverIdAndCompanyIdAndStatusIn(
                driver.getId(), companyId, new ArrayList<>(ShipmentStatus.ACTIVE)
        );
        double otherWeight = 0.0;
        double otherVolume = 0.0;
        int otherPallets = 0;
        boolean otherHasHazmat = false;
        boolean otherHasFood = false;

        for (Shipment active : driverActive) {
            if (tripShipmentIds.contains(active.getId())) {
                continue;
            }
            otherWeight += (active.getWeight() != null ? active.getWeight() : 0.0);
            otherVolume += (active.getVolumeM3() != null ? active.getVolumeM3() : 0.0);
            otherPallets += (active.getPalletCount() != null ? active.getPalletCount() : 0);
            if (Boolean.TRUE.equals(active.getIsHazmat())) otherHasHazmat = true;
            if (Boolean.TRUE.equals(active.getIsFoodGrade())) otherHasFood = true;
        }

        if ((hasHazmat && otherHasFood) || (hasFoodGrade && otherHasHazmat)) {
            throw new IllegalStateException(
                    "Təhlükəli yük (ADR) qida məhsulları ilə eyni nəqliyyat vasitəsində daşına bilməz!"
            );
        }

        // 4. Çoxölçülü tutum (Çəki, Həcm m³, Palet) yoxlanışı
        double totalWeight = round2(tripWeight + otherWeight);
        double totalVolume = round2(tripVolume + otherVolume);
        int totalPallets = tripPallets + otherPallets;

        if (driver.getMaxCapacity() != null && totalWeight > driver.getMaxCapacity()) {
            throw new IllegalStateException("Çəki limiti aşılır! Maksimum: " + driver.getMaxCapacity()
                    + " kq, Cəmi yük: " + totalWeight + " kq.");
        }
        if (totalVolume > 0 && driver.getMaxVolumeM3() != null && totalVolume > driver.getMaxVolumeM3()) {
            throw new IllegalStateException("Həcm limiti aşılır! Maksimum: " + driver.getMaxVolumeM3()
                    + " m³, Cəmi həcm: " + totalVolume + " m³.");
        }
        if (totalPallets > 0 && driver.getMaxPalletCount() != null && totalPallets > driver.getMaxPalletCount()) {
            throw new IllegalStateException("Palet limiti aşılır! Maksimum: " + driver.getMaxPalletCount()
                    + " palet, Cəmi palet: " + totalPallets + " palet.");
        }
    }

    private void assignTripDriverToUnassignedShipments(Trip trip, Driver driver, List<Shipment> shipments) {
        LocalDateTime now = LocalDateTime.now(clock);
        List<Shipment> updated = new ArrayList<>();
        for (Shipment s : shipments) {
            if (s.getDriver() == null) {
                s.setDriver(driver);
                if (s.getStatus() == ShipmentStatus.PENDING) {
                    s.setStatus(ShipmentStatus.SCHEDULED);
                }
                updated.add(s);
                historyRepository.save(ShipmentHistory.builder()
                        .shipment(s)
                        .status(s.getStatus())
                        .description("Reys (" + trip.getTripNumber() + ") sürücüsü təyin edildi: "
                                + driver.getFirstName() + " " + driver.getLastName())
                        .timestamp(now)
                        .build());
            }
        }
        if (!updated.isEmpty()) {
            shipmentRepository.saveAll(updated);
        }
    }

    private double[] computeAllocationShares(List<Shipment> shipments, CostAllocationMethod method) {
        int n = shipments.size();
        double[] shares = new double[n];

        if (method == CostAllocationMethod.EQUAL) {
            Arrays.fill(shares, 1.0);
            return shares;
        }

        if (method == CostAllocationMethod.BY_VOLUME) {
            double totalVol = 0.0;
            for (int i = 0; i < n; i++) {
                Double v = shipments.get(i).getVolumeM3();
                shares[i] = (v != null && v > 0) ? v : 0.0;
                totalVol += shares[i];
            }
            if (totalVol > 0.0) {
                return shares;
            }
            // Həcm 0-dırsa çəkiyə fallback et
        }

        // BY_WEIGHT (və ya BY_VOLUME fallback)
        double totalWeight = 0.0;
        for (int i = 0; i < n; i++) {
            Double w = shipments.get(i).getWeight();
            shares[i] = (w != null && w > 0) ? w : 0.0;
            totalWeight += shares[i];
        }
        if (totalWeight > 0.0) {
            return shares;
        }

        Arrays.fill(shares, 1.0);
        return shares;
    }

    private BigDecimal[] allocateAmount(BigDecimal totalAmount, double[] shares) {
        int n = shares.length;
        BigDecimal[] result = new BigDecimal[n];
        BigDecimal scaledTotal = toMoney(totalAmount);

        if (scaledTotal.compareTo(BigDecimal.ZERO) == 0) {
            Arrays.fill(result, BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP));
            return result;
        }

        BigDecimal totalShare = BigDecimal.ZERO;
        int largestIdx = 0;
        double largestShare = -1.0;

        for (int i = 0; i < n; i++) {
            totalShare = totalShare.add(BigDecimal.valueOf(shares[i]));
            if (shares[i] >= largestShare) {
                largestShare = shares[i];
                largestIdx = i;
            }
        }

        BigDecimal allocatedSum = BigDecimal.ZERO;
        for (int i = 0; i < n; i++) {
            if (shares[i] <= 0.0) {
                result[i] = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
            } else {
                BigDecimal part = scaledTotal
                        .multiply(BigDecimal.valueOf(shares[i]))
                        .divide(totalShare, 2, RoundingMode.HALF_UP);
                result[i] = part;
                allocatedSum = allocatedSum.add(part);
            }
        }

        // Yuvarlaqlaşdırma qalığını (məs. 0.01) ən böyük/sonuncu yükə əlavə et ki, cəm 100% bərabər olsun
        BigDecimal remainder = scaledTotal.subtract(allocatedSum).setScale(2, RoundingMode.HALF_UP);
        if (remainder.compareTo(BigDecimal.ZERO) != 0) {
            result[largestIdx] = result[largestIdx].add(remainder).setScale(2, RoundingMode.HALF_UP);
        }

        return result;
    }

    private TripResponseDto toDto(Trip trip, String currency) {
        List<Shipment> shipments = shipmentRepository.findByTripIdAndCompanyIdOrderByIdAsc(
                trip.getId(), trip.getCompany().getId()
        );

        double totalWeight = 0.0;
        double totalVolume = 0.0;
        int totalPallets = 0;
        BigDecimal totalRevenue = BigDecimal.ZERO;

        List<TripResponseDto.TripShipmentItemDto> items = new ArrayList<>();
        for (Shipment s : shipments) {
            totalWeight += (s.getWeight() != null ? s.getWeight() : 0.0);
            totalVolume += (s.getVolumeM3() != null ? s.getVolumeM3() : 0.0);
            totalPallets += (s.getPalletCount() != null ? s.getPalletCount() : 0);

            BigDecimal rev = toMoney(s.getFreightCost())
                    .add(toMoney(s.getFuelSurcharge()))
                    .add(toMoney(s.getInternationalFee()))
                    .add(toMoney(s.getDetentionFee()))
                    .setScale(2, RoundingMode.HALF_UP);
            totalRevenue = totalRevenue.add(rev);

            BigDecimal cCost = toMoney(s.getCarrierCost());
            BigDecimal fCost = toMoney(s.getActualFuelCost());
            BigDecimal tCost = toMoney(s.getTollAndOtherCost());
            BigDecimal internalTotal = cCost.add(fCost).add(tCost).setScale(2, RoundingMode.HALF_UP);
            BigDecimal netProfit = rev.subtract(internalTotal).setScale(2, RoundingMode.HALF_UP);
            BigDecimal marginPct = rev.compareTo(BigDecimal.ZERO) > 0
                    ? netProfit.multiply(BigDecimal.valueOf(100)).divide(rev, 2, RoundingMode.HALF_UP)
                    : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

            items.add(TripResponseDto.TripShipmentItemDto.builder()
                    .id(s.getId())
                    .trackingNumber(s.getTrackingNumber())
                    .origin(s.getOrigin())
                    .destination(s.getDestination())
                    .status(s.getStatus() != null ? s.getStatus().name() : null)
                    .statusDisplayName(s.getStatus() != null ? s.getStatus().getDisplayName() : null)
                    .weight(s.getWeight())
                    .volumeM3(s.getVolumeM3())
                    .palletCount(s.getPalletCount())
                    .requiresRefrigeration(Boolean.TRUE.equals(s.getRequiresRefrigeration()))
                    .isHazmat(Boolean.TRUE.equals(s.getIsHazmat()))
                    .isFoodGrade(Boolean.TRUE.equals(s.getIsFoodGrade()))
                    .totalCost(rev)
                    .carrierCost(cCost)
                    .actualFuelCost(fCost)
                    .tollAndOtherCost(tCost)
                    .totalInternalCost(internalTotal)
                    .netProfit(netProfit)
                    .marginPercent(marginPct)
                    .lossMaking(netProfit.compareTo(BigDecimal.ZERO) < 0)
                    .build());
        }

        totalWeight = round2(totalWeight);
        totalVolume = round2(totalVolume);
        totalRevenue = totalRevenue.setScale(2, RoundingMode.HALF_UP);

        BigDecimal carrierCost = toMoney(trip.getTripCarrierCost());
        BigDecimal fuelCost = toMoney(trip.getTripFuelCost());
        BigDecimal tollCost = toMoney(trip.getTripTollAndOtherCost());
        BigDecimal totalTripCost = carrierCost.add(fuelCost).add(tollCost).setScale(2, RoundingMode.HALF_UP);

        BigDecimal tripNetProfit = totalRevenue.subtract(totalTripCost).setScale(2, RoundingMode.HALF_UP);
        BigDecimal tripMarginPercent = totalRevenue.compareTo(BigDecimal.ZERO) > 0
                ? tripNetProfit.multiply(BigDecimal.valueOf(100)).divide(totalRevenue, 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        Driver d = trip.getDriver();
        Double weightUtil = (d != null && d.getMaxCapacity() != null && d.getMaxCapacity() > 0)
                ? round2((totalWeight / d.getMaxCapacity()) * 100.0)
                : null;
        Double volumeUtil = (d != null && d.getMaxVolumeM3() != null && d.getMaxVolumeM3() > 0)
                ? round2((totalVolume / d.getMaxVolumeM3()) * 100.0)
                : null;
        Double palletUtil = (d != null && d.getMaxPalletCount() != null && d.getMaxPalletCount() > 0)
                ? round2(((double) totalPallets / d.getMaxPalletCount()) * 100.0)
                : null;

        TripStatus st = trip.getStatus() != null ? trip.getStatus() : TripStatus.PLANNED;
        CostAllocationMethod method = trip.getAllocationMethod() != null
                ? trip.getAllocationMethod()
                : CostAllocationMethod.BY_WEIGHT;

        return TripResponseDto.builder()
                .id(trip.getId())
                .tripNumber(trip.getTripNumber())
                .title(trip.getTitle())
                .corridorName(trip.getCorridorName())
                .status(st)
                .statusDisplayName(st.getDisplayName())
                .driverId(d != null ? d.getId() : null)
                .driverFullName(d != null ? d.getFirstName() + " " + d.getLastName() : null)
                .driverVehiclePlate(d != null ? d.getVehiclePlate() : null)
                .driverMaxCapacity(d != null ? d.getMaxCapacity() : null)
                .driverMaxVolumeM3(d != null ? d.getMaxVolumeM3() : null)
                .driverMaxPalletCount(d != null ? d.getMaxPalletCount() : null)
                .driverHasRefrigeration(d != null ? Boolean.TRUE.equals(d.getHasRefrigeration()) : null)
                .driverAdrCertified(d != null ? Boolean.TRUE.equals(d.getAdrCertified()) : null)
                .plannedDepartureAt(trip.getPlannedDepartureAt())
                .startedAt(trip.getStartedAt())
                .completedAt(trip.getCompletedAt())
                .allocationMethod(method)
                .allocationMethodDisplayName(method.getDisplayName())
                .tripCarrierCost(carrierCost)
                .tripFuelCost(fuelCost)
                .tripTollAndOtherCost(tollCost)
                .totalTripCost(totalTripCost)
                .currency(currency)
                .shipmentCount(items.size())
                .totalWeight(totalWeight)
                .totalVolumeM3(totalVolume)
                .totalPallets(totalPallets)
                .weightUtilizationPercent(weightUtil)
                .volumeUtilizationPercent(volumeUtil)
                .palletUtilizationPercent(palletUtil)
                .totalRevenue(totalRevenue)
                .tripNetProfit(tripNetProfit)
                .tripMarginPercent(tripMarginPercent)
                .lossMaking(tripNetProfit.compareTo(BigDecimal.ZERO) < 0)
                .notes(trip.getNotes())
                .shipments(items)
                .createdAt(trip.getCreatedAt())
                .updatedAt(trip.getUpdatedAt())
                .build();
    }

    private Trip findTripEntity(Long id, Long companyId) {
        return tripRepository.findByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə reys tapılmadı: " + id));
    }

    private Driver resolveDriver(Long driverId, Long companyId) {
        if (driverId == null) {
            return null;
        }
        return driverRepository.findByIdAndCompanyId(driverId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə sürücü tapılmadı: " + driverId));
    }

    private String resolveTitle(String title, String corridorName) {
        String t = trimToNull(title);
        if (t != null) return t;
        String c = trimToNull(corridorName);
        if (c != null) return c;
        throw new IllegalArgumentException("Reys başlığı (title) və ya dəhliz adı (corridorName) boş ola bilməz!");
    }

    private String generateUniqueTripNumber(Long companyId, int year) {
        String candidate;
        do {
            candidate = "TRP-" + year + "-" + UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase();
        } while (tripRepository.existsByTripNumberAndCompanyId(candidate, companyId));
        return candidate;
    }

    private BigDecimal toMoney(BigDecimal val) {
        return (val != null ? val : BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }

    private double round2(double value) {
        return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).doubleValue();
    }

    private String trimToNull(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
