package com.logistics.crm.repository;

import com.logistics.crm.entity.Customer;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CustomerRepository extends JpaRepository<Customer, Long> {
    List<Customer> findByCompanyId(Long companyId);
    Page<Customer> findByCompanyId(Long companyId, Pageable pageable);

    @Query("SELECT c FROM Customer c WHERE c.company.id = :companyId " +
            "AND (LOWER(c.companyName) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(c.fullName) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(c.email) LIKE LOWER(CONCAT('%', :search, '%')))")
    Page<Customer> searchByCompanyId(
            @Param("companyId") Long companyId,
            @Param("search") String search,
            Pageable pageable
    );

    Optional<Customer> findByIdAndCompanyId(Long id, Long companyId);
    Optional<Customer> findByUserIdAndCompanyId(Long userId, Long companyId);
    long countByCompanyId(Long companyId);
}