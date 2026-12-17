package com.logistics.crm.repository;

import com.logistics.crm.entity.SalesQuote;
import com.logistics.crm.enums.QuoteStage;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface SalesQuoteRepository extends JpaRepository<SalesQuote, Long> {

    @EntityGraph(attributePaths = {"customer"})
    Optional<SalesQuote> findByIdAndCompanyId(Long id, Long companyId);

    boolean existsByQuoteNumberAndCompanyId(String quoteNumber, Long companyId);

    @EntityGraph(attributePaths = {"customer"})
    List<SalesQuote> findByCompanyIdOrderByCreatedAtDesc(Long companyId);

    @EntityGraph(attributePaths = {"customer"})
    @Query("SELECT q FROM SalesQuote q LEFT JOIN q.customer c " +
            "WHERE q.company.id = :companyId " +
            "AND (:stage IS NULL OR q.stage = :stage) " +
            "AND (:search IS NULL OR :search = '' " +
            "OR LOWER(q.quoteNumber) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(COALESCE(q.prospectCompanyName, '')) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(COALESCE(q.prospectContactName, '')) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(COALESCE(c.companyName, '')) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(q.origin) LIKE LOWER(CONCAT('%', :search, '%')) " +
            "OR LOWER(q.destination) LIKE LOWER(CONCAT('%', :search, '%'))) " +
            "ORDER BY q.id DESC")
    List<SalesQuote> searchByCompanyId(
            @Param("companyId") Long companyId,
            @Param("stage") QuoteStage stage,
            @Param("search") String search
    );
}
