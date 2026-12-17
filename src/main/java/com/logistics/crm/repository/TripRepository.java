package com.logistics.crm.repository;

import com.logistics.crm.entity.Trip;
import com.logistics.crm.enums.TripStatus;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface TripRepository extends JpaRepository<Trip, Long> {

    @EntityGraph(attributePaths = {"driver"})
    Optional<Trip> findByIdAndCompanyId(Long id, Long companyId);

    boolean existsByTripNumberAndCompanyId(String tripNumber, Long companyId);

    boolean existsByDriverIdAndCompanyId(Long driverId, Long companyId);

    @EntityGraph(attributePaths = {"driver"})
    @Query("SELECT t FROM Trip t LEFT JOIN t.driver d " +
            "WHERE t.company.id = :companyId " +
            "AND (:status IS NULL OR t.status = :status) " +
            "AND (:search IS NULL OR :search = '' " +
            "OR LOWER(t.tripNumber) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(t.title) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(COALESCE(t.corridorName, '')) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(COALESCE(d.firstName, '')) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(COALESCE(d.lastName, '')) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(COALESCE(d.vehiclePlate, '')) LIKE LOWER(CONCAT('%', :search, '%'))) " +
            "ORDER BY t.id DESC")
    List<Trip> searchByCompanyId(
            @Param("companyId") Long companyId,
            @Param("status") TripStatus status,
            @Param("search") String search
    );
}
