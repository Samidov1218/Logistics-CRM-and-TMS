package com.logistics.crm.repository;

import com.logistics.crm.entity.ShipmentHistory;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ShipmentHistoryRepository extends JpaRepository<ShipmentHistory, Long>{
    List<ShipmentHistory> findByShipmentIdOrderByTimestampAsc(Long shipmentId);
    void deleteByShipmentId(Long shipmentId);
}