package com.logistics.crm.service;

import com.logistics.crm.dto.tracking.PublicTrackingResponseDto;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.repository.ShipmentHistoryRepository;
import com.logistics.crm.repository.ShipmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.NoSuchElementException;

@Service
@RequiredArgsConstructor
public class PublicTrackingService {

    private final ShipmentRepository shipmentRepository;
    private final ShipmentHistoryRepository historyRepository;

    @Transactional(readOnly = true)
    public PublicTrackingResponseDto trackShipment(String trackingNumber, String taxNumber) {
        if (trackingNumber == null || trackingNumber.isBlank()) {
            throw new IllegalArgumentException("İzləmə nömrəsi boş ola bilməz!");
        }

        List<Shipment> matches = shipmentRepository.findWithCompanyByTrackingNumber(trackingNumber.trim());

        if (taxNumber != null && !taxNumber.isBlank()) {
            String trimmedTax = taxNumber.trim();
            matches = matches.stream()
                    .filter(s -> s.getCompany() != null && trimmedTax.equals(s.getCompany().getTaxNumber()))
                    .toList();
        }

        if (matches.isEmpty()) {
            throw new NoSuchElementException("Bu izləmə nömrəsi ilə yük tapılmadı: " + trackingNumber);
        }
        if (matches.size() > 1) {
            throw new IllegalArgumentException("Birdən çox daşıyıcıda eyni izləmə nömrəsi tapıldı. Zəhmət olmasa daşıyıcı şirkətin VÖEN-ini (taxNumber) qeyd edin.");
        }

        Shipment shipment = matches.get(0);
        List<PublicTrackingResponseDto.PublicTrackingEventDto> events = historyRepository
                .findByShipmentIdOrderByTimestampAsc(shipment.getId())
                .stream()
                .map(h -> PublicTrackingResponseDto.PublicTrackingEventDto.builder()
                        .status(h.getStatus().name())
                        .statusDisplayName(h.getStatus().getDisplayName())
                        .description(h.getDescription())
                        .timestamp(h.getTimestamp())
                        .build())
                .toList();

        return PublicTrackingResponseDto.builder()
                .trackingNumber(shipment.getTrackingNumber())
                .carrierCompanyName(shipment.getCompany() != null ? shipment.getCompany().getName() : null)
                .origin(shipment.getOrigin())
                .destination(shipment.getDestination())
                .status(shipment.getStatus().name())
                .statusDisplayName(shipment.getStatus().getDisplayName())
                .isInternational(shipment.getIsInternational())
                .deliveredAt(shipment.getDeliveredAt())
                .receiverName(shipment.getReceiverName())
                .history(events)
                .build();
    }
}
