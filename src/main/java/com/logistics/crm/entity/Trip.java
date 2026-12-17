package com.logistics.crm.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.logistics.crm.enums.CostAllocationMethod;
import com.logistics.crm.enums.TripStatus;
import jakarta.persistence.*;
import lombok.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(
        name = "trips",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_trips_company_number", columnNames = {"company_id", "trip_number"})
        },
        indexes = {
                @Index(name = "idx_trips_company_id", columnList = "company_id"),
                @Index(name = "idx_trips_status", columnList = "status"),
                @Index(name = "idx_trips_driver_id", columnList = "driver_id")
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Trip extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "company_id", nullable = false)
    private Company company;

    @Column(name = "trip_number", nullable = false, length = 64)
    private String tripNumber;

    @Column(name = "title", nullable = false, length = 255)
    private String title;

    @Column(name = "corridor_name", length = 255)
    private String corridorName;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "driver_id")
    private Driver driver;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 50)
    private TripStatus status = TripStatus.PLANNED;

    @Column(name = "planned_departure_at")
    private LocalDateTime plannedDepartureAt;

    @Column(name = "started_at")
    private LocalDateTime startedAt;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    @Builder.Default
    @Enumerated(EnumType.STRING)
    @Column(name = "allocation_method", nullable = false, length = 50)
    private CostAllocationMethod allocationMethod = CostAllocationMethod.BY_WEIGHT;

    @Builder.Default
    @Column(name = "trip_carrier_cost", precision = 12, scale = 2, nullable = false)
    private BigDecimal tripCarrierCost = BigDecimal.ZERO;

    @Builder.Default
    @Column(name = "trip_fuel_cost", precision = 12, scale = 2, nullable = false)
    private BigDecimal tripFuelCost = BigDecimal.ZERO;

    @Builder.Default
    @Column(name = "trip_toll_and_other_cost", precision = 12, scale = 2, nullable = false)
    private BigDecimal tripTollAndOtherCost = BigDecimal.ZERO;

    @Column(name = "notes", length = 1000)
    private String notes;
}
