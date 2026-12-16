package com.logistics.crm.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import java.math.BigDecimal;

@ConfigurationProperties(prefix = "app")
public record AppProperties(Pricing pricing, Warehouse warehouse) {
    public record Pricing(
            BigDecimal tariffPerKm,
            BigDecimal fuelSurchargeRate,
            BigDecimal minimumCharge,
            BigDecimal roadFactor,
            String currency
    ) {}

    public record Warehouse(double latitude, double longitude) {}
}