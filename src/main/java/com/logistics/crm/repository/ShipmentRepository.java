package com.logistics.crm.repository;

import com.logistics.crm.entity.Shipment;
import com.logistics.crm.enums.ShipmentStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

@Repository
public interface ShipmentRepository extends JpaRepository<Shipment, Long>, JpaSpecificationExecutor<Shipment> {

    @Override
    @EntityGraph(attributePaths = {"customer", "driver", "trip"})
    Page<Shipment> findAll(@Nullable Specification<Shipment> spec, Pageable pageable);

    @Override
    @EntityGraph(attributePaths = {"customer", "driver", "trip"})
    List<Shipment> findAll(@Nullable Specification<Shipment> spec);

    @Override
    @EntityGraph(attributePaths = {"customer", "driver", "trip"})
    List<Shipment> findAll(@Nullable Specification<Shipment> spec, Sort sort);

    @EntityGraph(attributePaths = {"customer", "driver", "trip"})
    Page<Shipment> findByCompanyId(Long companyId, Pageable pageable);

    @EntityGraph(attributePaths = {"customer", "driver", "trip"})
    Page<Shipment> findByCompanyIdAndStatus(Long companyId, ShipmentStatus status, Pageable pageable);

    @EntityGraph(attributePaths = {"customer", "driver", "trip"})
    Optional<Shipment> findByIdAndCompanyId(Long id, Long companyId);

    @EntityGraph(attributePaths = {"customer", "driver", "company", "trip"})
    Optional<Shipment> findWithDetailsByIdAndCompanyId(Long id, Long companyId);

    boolean existsByIdAndCompanyId(Long id, Long companyId);

    boolean existsByCustomerIdAndCompanyId(Long customerId, Long companyId);

    boolean existsByDriverIdAndCompanyId(Long driverId, Long companyId);

    boolean existsByTrackingNumberAndCompanyId(String trackingNumber, Long companyId);

    @EntityGraph(attributePaths = {"customer", "driver"})
    List<Shipment> findByCustomerIdAndCompanyId(Long customerId, Long companyId);

    @EntityGraph(attributePaths = {"customer", "driver"})
    Optional<Shipment> findByTrackingNumberAndCompanyId(String trackingNumber, Long companyId);

    @EntityGraph(attributePaths = {"company"})
    List<Shipment> findWithCompanyByTrackingNumber(String trackingNumber);

    @EntityGraph(attributePaths = {"customer", "driver"})
    Page<Shipment> findByCustomerIdAndCompanyId(Long customerId, Long companyId, Pageable pageable);

    @EntityGraph(attributePaths = {"customer", "driver"})
    Page<Shipment> findByCustomerIdAndStatusAndCompanyId(Long customerId, ShipmentStatus status, Long companyId, Pageable pageable);

    @EntityGraph(attributePaths = {"customer", "driver"})
    List<Shipment> findByStatusAndCompanyId(ShipmentStatus status, Long companyId);

    @EntityGraph(attributePaths = {"customer", "driver"})
    List<Shipment> findByDestinationAndCompanyId(String destination, Long companyId);

    @EntityGraph(attributePaths = {"customer", "driver"})
    Page<Shipment> findByDriverIdAndCompanyId(Long driverId, Long companyId, Pageable pageable);

    @EntityGraph(attributePaths = {"customer", "driver"})
    Page<Shipment> findByDriverIdAndStatusAndCompanyId(Long driverId, ShipmentStatus status, Long companyId, Pageable pageable);

    @EntityGraph(attributePaths = {"customer"})
    List<Shipment> findByDriverIdAndCompanyIdAndStatusIn(Long driverId, Long companyId, List<ShipmentStatus> statuses);

    List<Shipment> findByCompanyIdAndDriverIsNotNullAndStatusIn(Long companyId, Collection<ShipmentStatus> statuses);

    @EntityGraph(attributePaths = {"customer", "driver", "trip"})
    List<Shipment> findByCompanyIdAndStatusIn(Long companyId, Collection<ShipmentStatus> statuses);

    @EntityGraph(attributePaths = {"customer", "driver", "trip"})
    List<Shipment> findByTripIdAndCompanyIdOrderByIdAsc(Long tripId, Long companyId);

    @EntityGraph(attributePaths = {"customer", "driver", "trip"})
    List<Shipment> findByIdInAndCompanyId(Collection<Long> ids, Long companyId);

    long countByCompanyId(Long companyId);

    long countByCompanyIdAndStatus(Long companyId, ShipmentStatus status);

    long countByCompanyIdAndStatusIn(Long companyId, Collection<ShipmentStatus> statuses);

    @Query("SELECT COALESCE(SUM(s.weight), 0) FROM Shipment s WHERE s.driver.id = :driverId AND s.company.id = :companyId AND s.status IN :statuses")
    Double getTotalActiveWeightByDriverAndCompany(
            @Param("driverId") Long driverId,
            @Param("companyId") Long companyId,
            @Param("statuses") Collection<ShipmentStatus> statuses
    );

    @Query("SELECT COALESCE(SUM(s.distanceKm), 0) FROM Shipment s WHERE s.company.id = :companyId AND s.status = 'COMPLETED'")
    Double getTotalDistanceKmByCompany(@Param("companyId") Long companyId);

    @Query("SELECT COALESCE(SUM(COALESCE(s.freightCost, 0) + COALESCE(s.fuelSurcharge, 0) + COALESCE(s.internationalFee, 0)), 0) " +
            "FROM Shipment s WHERE s.company.id = :companyId AND s.status = 'COMPLETED'")
    BigDecimal getTotalRevenueByCompany(@Param("companyId") Long companyId);
}