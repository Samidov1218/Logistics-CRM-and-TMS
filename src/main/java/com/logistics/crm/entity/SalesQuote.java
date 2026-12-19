package com.logistics.crm.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.logistics.crm.enums.Priority;
import com.logistics.crm.enums.QuoteStage;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(
        name = "sales_quotes",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_sales_quotes_company_number", columnNames = {"company_id", "quote_number"})
        },
        indexes = {
                @Index(name = "idx_sales_quotes_company_id", columnList = "company_id"),
                @Index(name = "idx_sales_quotes_stage", columnList = "stage"),
                @Index(name = "idx_sales_quotes_customer_id", columnList = "customer_id")
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SalesQuote extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "company_id", nullable = false)
    private Company company;

    @Column(name = "quote_number", nullable = false, length = 64)
    private String quoteNumber;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_id")
    private Customer customer;

    @Column(name = "prospect_company_name", length = 255)
    private String prospectCompanyName;

    @Column(name = "prospect_contact_name", length = 255)
    private String prospectContactName;

    @Column(name = "prospect_phone", length = 64)
    private String prospectPhone;

    @Column(name = "prospect_email", length = 255)
    private String prospectEmail;

    @Column(nullable = false, length = 255)
    private String origin;

    @Column(nullable = false, length = 255)
    private String destination;

    @Column(name = "origin_latitude")
    private Double originLatitude;

    @Column(name = "origin_longitude")
    private Double originLongitude;

    @Column(name = "latitude")
    private Double latitude;

    @Column(name = "longitude")
    private Double longitude;

    @Column(nullable = false)
    private Double weight;

    @Builder.Default
    @Column(name = "is_international", nullable = false)
    private Boolean isInternational = false;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(length = 50, nullable = false)
    private Priority priority = Priority.NORMAL;

    @Builder.Default
    @Column(name = "estimated_revenue", precision = 12, scale = 2, nullable = false)
    private BigDecimal estimatedRevenue = BigDecimal.ZERO;

    @Builder.Default
    @Column(name = "estimated_cost", precision = 12, scale = 2, nullable = false)
    private BigDecimal estimatedCost = BigDecimal.ZERO;

    @Builder.Default
    @Column(name = "win_probability", nullable = false)
    private Integer winProbability = 15;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(length = 50, nullable = false)
    private QuoteStage stage = QuoteStage.NEW_INQUIRY;

    @Column(name = "stage_updated_at", nullable = false)
    private LocalDateTime stageUpdatedAt;

    @Column(name = "expected_close_date")
    private LocalDate expectedCloseDate;

    @Column(length = 1000)
    private String notes;

    @Column(name = "lost_reason", length = 500)
    private String lostReason;

    @Column(name = "converted_shipment_id")
    private Long convertedShipmentId;
}
