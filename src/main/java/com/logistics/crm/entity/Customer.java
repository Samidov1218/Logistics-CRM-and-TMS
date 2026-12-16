package com.logistics.crm.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.*;

@Entity
@Table(name = "customers", indexes = {
        @Index(name = "idx_customers_company_id", columnList = "company_id")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Customer extends BaseAuditEntity {

    @JsonIgnore
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "company_id")
    private Company company;

    @JsonIgnore
    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", unique = true)
    private User user;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank(message = "Şirkət adı boş ola bilməz!")
    @Column(name = "company_name", nullable = false)
    private String companyName;

    @NotBlank(message = "Tam ad boş ola bilməz!")
    @Column(name = "full_name", nullable = false)
    private String fullName;

    private String phone;

    @Email(message = "Düzgün e-poçt ünvanı daxil edin!")
    @NotBlank(message = "E-poçt boş ola bilməz!")
    @Column(nullable = false)
    private String email;

    private String address;
}