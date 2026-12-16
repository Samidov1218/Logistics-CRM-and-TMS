package com.logistics.crm.repository.spec;

import com.logistics.crm.entity.Shipment;
import com.logistics.crm.enums.Priority;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.enums.ShipmentType;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.jpa.domain.Specification;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

public final class ShipmentSpecification {

    private ShipmentSpecification() {
    }

    public static Specification<Shipment> filter(
            Long companyId,
            ShipmentStatus status,
            Priority priority,
            ShipmentType type,
            Boolean isInternational,
            Long driverId,
            Long customerId,
            String keyword,
            LocalDateTime createdFrom,
            LocalDateTime createdTo
    ) {
        return (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            // Həmişə cari şirkətə görə izolyasiya
            predicates.add(cb.equal(root.get("company").get("id"), companyId));

            if (status != null) {
                predicates.add(cb.equal(root.get("status"), status));
            }
            if (priority != null) {
                predicates.add(cb.equal(root.get("priority"), priority));
            }
            if (type != null) {
                predicates.add(cb.equal(root.get("type"), type));
            }
            if (isInternational != null) {
                predicates.add(cb.equal(root.get("isInternational"), isInternational));
            }
            if (driverId != null) {
                predicates.add(cb.equal(root.get("driver").get("id"), driverId));
            }
            if (customerId != null) {
                predicates.add(cb.equal(root.get("customer").get("id"), customerId));
            }
            if (keyword != null && !keyword.isBlank()) {
                String pattern = "%" + keyword.trim().toLowerCase() + "%";
                predicates.add(cb.or(
                        cb.like(cb.lower(root.get("trackingNumber")), pattern),
                        cb.like(cb.lower(root.get("origin")), pattern),
                        cb.like(cb.lower(root.get("destination")), pattern)
                ));
            }
            if (createdFrom != null) {
                predicates.add(cb.greaterThanOrEqualTo(root.get("createdAt"), createdFrom));
            }
            if (createdTo != null) {
                predicates.add(cb.lessThanOrEqualTo(root.get("createdAt"), createdTo));
            }

            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }
}
