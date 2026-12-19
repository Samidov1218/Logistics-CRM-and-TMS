package com.logistics.crm.service;

import com.logistics.crm.entity.CompanySettings;
import com.logistics.crm.enums.Priority;
import com.logistics.crm.util.DistanceCalculatorUtil;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;

@Service
public class PricingService {

    public PricingResult calculate(
            CompanySettings settings,
            Double targetLatitude,
            Double targetLongitude,
            Priority priority,
            boolean isInternational
    ) {
        return calculate(settings, null, null, targetLatitude, targetLongitude, priority, isInternational);
    }

    public PricingResult calculate(
            CompanySettings settings,
            Double originLatitude,
            Double originLongitude,
            Double targetLatitude,
            Double targetLongitude,
            Priority priority,
            boolean isInternational
    ) {
        Priority effectivePriority = priority != null ? priority : Priority.NORMAL;

        BigDecimal calculatedDistance = BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        if (targetLatitude != null && targetLongitude != null) {
            double startLat = (originLatitude != null && originLongitude != null)
                    ? originLatitude
                    : settings.getWarehouseLatitude();
            double startLon = (originLatitude != null && originLongitude != null)
                    ? originLongitude
                    : settings.getWarehouseLongitude();

            double airDistance = DistanceCalculatorUtil.calculateDistance(
                    startLat,
                    startLon,
                    targetLatitude,
                    targetLongitude
            );
            calculatedDistance = BigDecimal.valueOf(airDistance)
                    .multiply(settings.getRoadFactor())
                    .setScale(2, RoundingMode.HALF_UP);
        }

        BigDecimal tariffPerKm = isInternational
                ? settings.getInternationalTariffPerKm()
                : settings.getDomesticTariffPerKm();

        BigDecimal freightCost = calculatedDistance
                .multiply(tariffPerKm)
                .multiply(effectivePriority.getMultiplier())
                .setScale(2, RoundingMode.HALF_UP);

        if (freightCost.compareTo(settings.getMinimumCharge()) < 0) {
            freightCost = settings.getMinimumCharge().setScale(2, RoundingMode.HALF_UP);
        }

        BigDecimal fuelSurcharge = freightCost
                .multiply(settings.getFuelSurchargeRate())
                .setScale(2, RoundingMode.HALF_UP);

        BigDecimal internationalFee = (isInternational && settings.getInternationalFixedFee() != null)
                ? settings.getInternationalFixedFee().setScale(2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);

        BigDecimal totalCost = freightCost
                .add(fuelSurcharge)
                .add(internationalFee)
                .setScale(2, RoundingMode.HALF_UP);

        return new PricingResult(
                calculatedDistance.doubleValue(),
                tariffPerKm.setScale(2, RoundingMode.HALF_UP),
                freightCost,
                fuelSurcharge,
                internationalFee,
                totalCost,
                settings.getCurrency()
        );
    }

    public record PricingResult(
            double distanceKm,
            BigDecimal appliedTariffPerKm,
            BigDecimal freightCost,
            BigDecimal fuelSurcharge,
            BigDecimal internationalFee,
            BigDecimal totalCost,
            String currency
    ) {}
}
