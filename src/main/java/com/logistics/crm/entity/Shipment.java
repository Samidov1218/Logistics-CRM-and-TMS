package com.logistics.crm.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.logistics.crm.enums.Priority;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.enums.ShipmentType;
import jakarta.persistence.*;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.LocalTime;

@Entity
@Table(
        name = "shipments",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_shipments_company_tracking", columnNames = {"company_id", "tracking_number"})
        },
        indexes = {
                @Index(name = "idx_shipments_company_id", columnList = "company_id"),
                @Index(name = "idx_shipments_status", columnList = "status"),
                @Index(name = "idx_shipments_driver_id", columnList = "driver_id"),
                @Index(name = "idx_shipments_customer_id", columnList = "customer_id"),
                @Index(name = "idx_shipments_tracking_number", columnList = "tracking_number"),
                @Index(name = "idx_shipments_trip_id", columnList = "trip_id")
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class Shipment extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "is_international")
    private Boolean isInternational = false;

    @NotBlank(message = "İzləmə nömrəsi boş ola bilməz!")
    @Column(name = "tracking_number", nullable = false)
    private String trackingNumber;

    @NotBlank(message = "Çıxış nöqtəsi (Origin) boş ola bilməz!")
    @Column(nullable = false)
    private String origin;

    @NotBlank(message = "Təyinat nöqtəsi (Destination) boş ola bilməz!")
    @Column(nullable = false)
    private String destination;

    @Column(name = "distance_km")
    private Double distanceKm;

    @Column(name = "freight_cost", precision = 12, scale = 2)
    private BigDecimal freightCost;

    @Column(length = 3)
    private String currency;

    @Column(name = "fuel_surcharge", precision = 12, scale = 2)
    private BigDecimal fuelSurcharge;

    @Column(name = "international_fee", precision = 12, scale = 2, nullable = false)
    private BigDecimal internationalFee = BigDecimal.ZERO;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 50)
    private ShipmentStatus status;

    @NotNull(message = "Çəki qeyd olunmalıdır!")
    @Min(value = 0, message = "Çəki mənfi ola bilməz!")
    @Column(nullable = false)
    private Double weight;

    @NotNull(message = "Yükün müştərisi qeyd edilməlidir!")
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_id", nullable = false)
    private Customer customer;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "driver_id")
    private Driver driver;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "company_id")
    private Company company;

    @Column(name = "origin_latitude")
    private Double originLatitude;

    @Column(name = "origin_longitude")
    private Double originLongitude;

    private Double latitude;
    private Double longitude;

    private LocalDateTime scheduledAt;
    private LocalTime timeWindowStart;
    private LocalTime timeWindowEnd;

    @Enumerated(EnumType.STRING)
    @Column(name = "priority", length = 50)
    private Priority priority = Priority.NORMAL;

    @Enumerated(EnumType.STRING)
    @Column(name = "previous_status", length = 50)
    private ShipmentStatus previousStatus;

    @Enumerated(EnumType.STRING)
    @Column(length = 50)
    private ShipmentType type;

    // Çatdırılma sübutu (Proof of Delivery - POD) və Beynəlxalq Gömrük sənədi
    @Column(name = "arrived_at_destination_at")
    private LocalDateTime arrivedAtDestinationAt;

    @Column(name = "delivered_at")
    private LocalDateTime deliveredAt;

    @Column(name = "is_late", nullable = false)
    private Boolean isLate = false;

    @Column(name = "receiver_name")
    private String receiverName;

    @Column(name = "delivery_note", length = 500)
    private String deliveryNote;

    @Column(name = "delivery_photo_url", length = 500)
    private String deliveryPhotoUrl;

    @Column(name = "customs_declaration_number")
    private String customsDeclarationNumber;

    // SAP TM: Daxili maya dəyəri (Profitability / Margin)
    @Column(name = "carrier_cost", precision = 12, scale = 2, nullable = false)
    private BigDecimal carrierCost = BigDecimal.ZERO;

    @Column(name = "actual_fuel_cost", precision = 12, scale = 2, nullable = false)
    private BigDecimal actualFuelCost = BigDecimal.ZERO;

    @Column(name = "toll_and_other_cost", precision = 12, scale = 2, nullable = false)
    private BigDecimal tollAndOtherCost = BigDecimal.ZERO;

    // SAP TM: Boşdayanma / Gözləmə cəriməsi (Demurrage / Detention)
    @Column(name = "waiting_started_at")
    private LocalDateTime waitingStartedAt;

    @Column(name = "waiting_ended_at")
    private LocalDateTime waitingEndedAt;

    @Column(name = "free_waiting_minutes")
    private Integer freeWaitingMinutes;

    @Column(name = "detention_rate_per_hour", precision = 10, scale = 2)
    private BigDecimal detentionRatePerHour;

    @Column(name = "detention_fee", precision = 12, scale = 2, nullable = false)
    private BigDecimal detentionFee = BigDecimal.ZERO;

    // SAP TM Pillə 3A: Çoxölçülü tutum, avadanlıq uyğunluğu və LTL Reys (Trip) bağlılığı
    @Column(name = "volume_m3")
    private Double volumeM3;

    @Column(name = "pallet_count")
    private Integer palletCount;

    @Column(name = "requires_refrigeration", nullable = false)
    private Boolean requiresRefrigeration = false;

    @Column(name = "is_hazmat", nullable = false)
    private Boolean isHazmat = false;

    @Column(name = "is_food_grade", nullable = false)
    private Boolean isFoodGrade = false;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "trip_id")
    private Trip trip;
}