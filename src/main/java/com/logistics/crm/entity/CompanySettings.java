package com.logistics.crm.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;

@Entity
@Table(name = "company_settings")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class CompanySettings extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "company_id", nullable = false, unique = true)
    private Company company;

    @Column(name = "warehouse_name", nullable = false)
    private String warehouseName;

    @Column(name = "warehouse_latitude", nullable = false)
    private Double warehouseLatitude;

    @Column(name = "warehouse_longitude", nullable = false)
    private Double warehouseLongitude;

    @Column(name = "domestic_tariff_per_km", precision = 12, scale = 2, nullable = false)
    private BigDecimal domesticTariffPerKm;

    @Column(name = "international_tariff_per_km", precision = 12, scale = 2, nullable = false)
    private BigDecimal internationalTariffPerKm;

    @Builder.Default
    @Column(name = "international_fixed_fee", precision = 12, scale = 2, nullable = false)
    private BigDecimal internationalFixedFee = BigDecimal.ZERO;

    @Column(name = "fuel_surcharge_rate", precision = 6, scale = 4, nullable = false)
    private BigDecimal fuelSurchargeRate;

    @Column(name = "minimum_charge", precision = 12, scale = 2, nullable = false)
    private BigDecimal minimumCharge;

    @Column(name = "road_factor", precision = 6, scale = 2, nullable = false)
    private BigDecimal roadFactor;

    @Column(length = 3, nullable = false)
    private String currency;

    @Column(length = 64, nullable = false)
    private String timezone;

    @Column(name = "company_phone", length = 50)
    private String companyPhone;

    @Column(name = "company_email", length = 150)
    private String companyEmail;

    @Column(name = "company_website", length = 150)
    private String companyWebsite;

    @Column(name = "tax_id", length = 64)
    private String taxId;

    @Column(name = "invoice_notes", length = 500)
    private String invoiceNotes;

    @Column(name = "logo_path", length = 500)
    private String logoPath;

    @Builder.Default
    @Column(name = "default_free_waiting_minutes", nullable = false)
    private Integer defaultFreeWaitingMinutes = 120;

    @Builder.Default
    @Column(name = "default_detention_rate_per_hour", precision = 10, scale = 2, nullable = false)
    private BigDecimal defaultDetentionRatePerHour = new BigDecimal("25.00");
}
