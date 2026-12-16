package com.logistics.crm.repository;

import com.logistics.crm.entity.Driver;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface DriverRepository extends JpaRepository<Driver, Long> {
    Optional<Driver> findByEmail(String email);
    Optional<Driver> findByEmailAndCompanyId(String email, Long companyId);
    boolean existsByEmailAndCompanyId(String email, Long companyId);
    boolean existsByEmailAndCompanyIdAndIdNot(String email, Long companyId, Long id);
    Optional<Driver> findByUserId(Long userId);
    Optional<Driver> findByUserIdAndCompanyId(Long userId, Long companyId);
    boolean existsByVehiclePlate(String vehiclePlate);
    boolean existsByVehiclePlateAndCompanyId(String vehiclePlate, Long companyId);
    boolean existsByVehiclePlateAndCompanyIdAndIdNot(String vehiclePlate, Long companyId, Long id);
    List<Driver> findByCompanyId(Long companyId);
    Page<Driver> findByCompanyId(Long companyId, Pageable pageable);

    @Query("SELECT d FROM Driver d WHERE d.company.id = :companyId " +
            "AND (:resting IS NULL OR d.isResting = :resting) " +
            "AND (:search IS NULL OR :search = '' " +
            "OR LOWER(d.firstName) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(d.lastName) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(d.email) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(d.vehiclePlate) LIKE LOWER(CONCAT('%', :search, '%')))")
    Page<Driver> searchByCompanyId(
            @Param("companyId") Long companyId,
            @Param("search") String search,
            @Param("resting") Boolean resting,
            Pageable pageable
    );

    Optional<Driver> findByIdAndCompanyId(Long id, Long companyId);
    long countByCompanyId(Long companyId);
    long countByCompanyIdAndIsRestingTrue(Long companyId);
}