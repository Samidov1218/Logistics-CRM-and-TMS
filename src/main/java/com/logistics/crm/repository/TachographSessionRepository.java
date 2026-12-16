package com.logistics.crm.repository;

import com.logistics.crm.entity.TachographSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface TachographSessionRepository extends JpaRepository<TachographSession, Long> {

    Optional<TachographSession> findFirstByDriverIdAndCompanyIdAndEndedAtIsNullOrderByStartedAtDesc(Long driverId, Long companyId);

    @Query("SELECT ts FROM TachographSession ts WHERE ts.driver.id = :driverId AND ts.company.id = :companyId " +
            "AND (ts.endedAt IS NULL OR ts.endedAt >= :since) ORDER BY ts.startedAt ASC")
    List<TachographSession> findRecentSessionsForDriver(
            @Param("driverId") Long driverId,
            @Param("companyId") Long companyId,
            @Param("since") LocalDateTime since
    );

    void deleteByDriverId(Long driverId);
}
