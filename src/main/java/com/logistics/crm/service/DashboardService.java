package com.logistics.crm.service;

import com.logistics.crm.dto.DashboardResponseDto;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.CompanySettings;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.repository.CustomerRepository;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.repository.spec.ShipmentSpecification;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
@RequiredArgsConstructor
public class DashboardService {

    private static final Set<ShipmentStatus> IN_TRANSIT_STATUSES = EnumSet.of(
            ShipmentStatus.ON_ROUTE,
            ShipmentStatus.TRANSIT,
            ShipmentStatus.AT_BORDER,
            ShipmentStatus.CUSTOMS_CLEARANCE,
            ShipmentStatus.SERVICING
    );

    private final ShipmentRepository shipmentRepository;
    private final CustomerRepository customerRepository;
    private final DriverRepository driverRepository;
    private final CompanySettingsService companySettingsService;
    private final CurrentUserService currentUserService;

    @Transactional(readOnly = true)
    public DashboardResponseDto getDashboardStats(LocalDate from, LocalDate to) {
        if (from != null && to != null && from.isAfter(to)) {
            throw new IllegalArgumentException("Başlanğıc tarixi (from) bitiş tarixindən (to) sonra ola bilməz!");
        }

        Company company = currentUserService.getCurrentCompany();
        Long companyId = company.getId();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);

        LocalDateTime fromDt = (from != null) ? from.atStartOfDay() : null;
        LocalDateTime toDt = (to != null) ? to.atTime(LocalTime.MAX) : null;

        var spec = ShipmentSpecification.filter(
                companyId, null, null, null, null, null, null, null, fromDt, toDt
        );
        List<Shipment> shipments = shipmentRepository.findAll(spec);

        Map<String, Long> statusCounts = new LinkedHashMap<>();
        for (ShipmentStatus status : ShipmentStatus.values()) {
            statusCounts.put(status.name(), 0L);
        }

        long pendingCount = 0;
        long deliveredCount = 0;
        long inTransitCount = 0;
        long failedCount = 0;
        long lateCount = 0;
        long domesticCount = 0;
        long internationalCount = 0;

        double totalDistance = 0.0;
        BigDecimal totalRevenue = BigDecimal.ZERO;
        BigDecimal domesticRevenue = BigDecimal.ZERO;
        BigDecimal internationalRevenue = BigDecimal.ZERO;
        BigDecimal totalFuel = BigDecimal.ZERO;
        BigDecimal totalIntlFee = BigDecimal.ZERO;
        BigDecimal totalDetentionFee = BigDecimal.ZERO;
        BigDecimal totalInternalCost = BigDecimal.ZERO;
        long lossMakingCount = 0;

        for (Shipment s : shipments) {
            ShipmentStatus st = s.getStatus();
            if (st != null) {
                statusCounts.merge(st.name(), 1L, Long::sum);
            }

            boolean intl = Boolean.TRUE.equals(s.getIsInternational());
            if (intl) {
                internationalCount++;
            } else {
                domesticCount++;
            }

            if (st == ShipmentStatus.PENDING) {
                pendingCount++;
            } else if (st == ShipmentStatus.FAILED) {
                failedCount++;
            } else if (st != null && IN_TRANSIT_STATUSES.contains(st)) {
                inTransitCount++;
            } else if (st == ShipmentStatus.COMPLETED) {
                deliveredCount++;
                if (Boolean.TRUE.equals(s.getIsLate())) {
                    lateCount++;
                }
                if (s.getDistanceKm() != null) {
                    totalDistance += s.getDistanceKm();
                }
                BigDecimal freight = s.getFreightCost() != null ? s.getFreightCost() : BigDecimal.ZERO;
                BigDecimal fuel = s.getFuelSurcharge() != null ? s.getFuelSurcharge() : BigDecimal.ZERO;
                BigDecimal intlFee = s.getInternationalFee() != null ? s.getInternationalFee() : BigDecimal.ZERO;
                BigDecimal detention = s.getDetentionFee() != null ? s.getDetentionFee() : BigDecimal.ZERO;
                BigDecimal billed = freight.add(fuel).add(intlFee).add(detention);

                BigDecimal carrier = s.getCarrierCost() != null ? s.getCarrierCost() : BigDecimal.ZERO;
                BigDecimal actualFuel = s.getActualFuelCost() != null ? s.getActualFuelCost() : BigDecimal.ZERO;
                BigDecimal toll = s.getTollAndOtherCost() != null ? s.getTollAndOtherCost() : BigDecimal.ZERO;
                BigDecimal internal = carrier.add(actualFuel).add(toll);

                totalRevenue = totalRevenue.add(billed);
                totalFuel = totalFuel.add(fuel);
                totalIntlFee = totalIntlFee.add(intlFee);
                totalDetentionFee = totalDetentionFee.add(detention);
                totalInternalCost = totalInternalCost.add(internal);

                if (billed.subtract(internal).compareTo(BigDecimal.ZERO) < 0) {
                    lossMakingCount++;
                }

                if (intl) {
                    internationalRevenue = internationalRevenue.add(billed);
                } else {
                    domesticRevenue = domesticRevenue.add(billed);
                }
            }
        }

        double otdr = 0.0;
        if (deliveredCount > 0) {
            long onTimeCount = deliveredCount - lateCount;
            otdr = BigDecimal.valueOf((onTimeCount * 100.0) / deliveredCount)
                    .setScale(2, RoundingMode.HALF_UP)
                    .doubleValue();
        }

        double roundedDist = BigDecimal.valueOf(totalDistance).setScale(2, RoundingMode.HALF_UP).doubleValue();
        BigDecimal scaledRevenue = totalRevenue.setScale(2, RoundingMode.HALF_UP);
        BigDecimal scaledInternal = totalInternalCost.setScale(2, RoundingMode.HALF_UP);
        BigDecimal scaledNetProfit = scaledRevenue.subtract(scaledInternal).setScale(2, RoundingMode.HALF_UP);
        BigDecimal avgMargin = scaledRevenue.compareTo(BigDecimal.ZERO) > 0
                ? scaledNetProfit.multiply(BigDecimal.valueOf(100)).divide(scaledRevenue, 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        return DashboardResponseDto.builder()
                .totalShipments(shipments.size())
                .pendingShipments(pendingCount)
                .deliveredShipments(deliveredCount)
                .inTransitShipments(inTransitCount)
                .failedShipments(failedCount)
                .lateShipments(lateCount)
                .onTimeDeliveryRate(otdr)
                .domesticShipments(domesticCount)
                .internationalShipments(internationalCount)
                .domesticRevenue(domesticRevenue.setScale(2, RoundingMode.HALF_UP))
                .internationalRevenue(internationalRevenue.setScale(2, RoundingMode.HALF_UP))
                .totalCustomers(customerRepository.countByCompanyId(companyId))
                .totalDrivers(driverRepository.countByCompanyId(companyId))
                .restingDrivers(driverRepository.countByCompanyIdAndIsRestingTrue(companyId))
                .totalDistanceKm(roundedDist)
                .totalRevenue(scaledRevenue)
                .totalFuelSurcharge(totalFuel.setScale(2, RoundingMode.HALF_UP))
                .totalInternationalFee(totalIntlFee.setScale(2, RoundingMode.HALF_UP))
                .totalDetentionFee(totalDetentionFee.setScale(2, RoundingMode.HALF_UP))
                .totalInternalCost(scaledInternal)
                .totalNetProfit(scaledNetProfit)
                .averageMarginPercent(avgMargin)
                .lossMakingShipments(lossMakingCount)
                .currency(settings.getCurrency())
                .statusCounts(statusCounts)
                .build();
    }
}