package com.logistics.crm.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;
import java.time.LocalTime;

@Entity
@Table(
        name = "drivers",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_drivers_company_email", columnNames = {"company_id", "email"}),
                @UniqueConstraint(name = "uk_drivers_company_plate", columnNames = {"company_id", "vehicle_plate"})
        },
        indexes = {
                @Index(name = "idx_drivers_company_id", columnList = "company_id"),
                @Index(name = "idx_drivers_email", columnList = "email")
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Driver extends BaseAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String firstName;

    @Column(nullable = false)
    private String lastName;

    @Column(nullable = false)
    private String phone;

    @Column(nullable = false)
    private String email;

    @Column(name = "vehicle_plate", nullable = false)
    private String vehiclePlate;

    @Column(name = "max_capacity")
    private Double maxCapacity;

    @Builder.Default
    @Column(name = "max_volume_m3")
    private Double maxVolumeM3 = 82.0;

    @Builder.Default
    @Column(name = "max_pallet_count")
    private Integer maxPalletCount = 33;

    @Builder.Default
    @Column(name = "has_refrigeration", nullable = false)
    private Boolean hasRefrigeration = false;

    @Builder.Default
    @Column(name = "adr_certified", nullable = false)
    private Boolean adrCertified = false;

    @Column(name = "shift_start")
    private LocalTime shiftStart;

    @Column(name = "shift_end")
    private LocalTime shiftEnd;

    @Builder.Default
    @Column(name = "is_resting")
    private Boolean isResting = false;

    @Column(name = "current_latitude")
    private Double currentLatitude;

    @Column(name = "current_longitude")
    private Double currentLongitude;

    @Column(name = "current_speed_kmh")
    private Double currentSpeedKmh;

    @Column(name = "last_location_updated_at")
    private LocalDateTime lastLocationUpdatedAt;

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "company_id")
    private Company company;

    @JsonIgnore
    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", unique = true)
    private User user;
}
