package com.logistics.crm.service;

import com.logistics.crm.dto.ShipmentHistoryDto;
import com.logistics.crm.dto.ShipmentRequestDto;
import com.logistics.crm.dto.ShipmentResponseDto;
import com.logistics.crm.dto.portal.CustomerOrderRequestDto;
import com.logistics.crm.entity.Customer;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.entity.User;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.repository.CustomerRepository;
import com.logistics.crm.repository.ShipmentHistoryRepository;
import com.logistics.crm.repository.ShipmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.NoSuchElementException;

@Service
@RequiredArgsConstructor
public class CustomerPortalService {

    private final CustomerRepository customerRepository;
    private final ShipmentRepository shipmentRepository;
    private final ShipmentHistoryRepository historyRepository;
    private final ShipmentService shipmentService;
    private final InvoiceService invoiceService;
    private final CurrentUserService currentUserService;

    @Transactional(readOnly = true)
    public Page<ShipmentResponseDto> getMyShipments(ShipmentStatus status, Pageable pageable) {
        Customer customer = resolveCurrentCustomer();
        Long companyId = currentUserService.getCurrentCompanyId();

        Page<Shipment> page = (status != null)
                ? shipmentRepository.findByCustomerIdAndStatusAndCompanyId(customer.getId(), status, companyId, pageable)
                : shipmentRepository.findByCustomerIdAndCompanyId(customer.getId(), companyId, pageable);

        return page.map(shipmentService::convertToDto);
    }

    @Transactional(readOnly = true)
    public ShipmentResponseDto getMyShipmentById(Long shipmentId) {
        Shipment shipment = findOwnedShipment(shipmentId);
        return shipmentService.convertToDto(shipment);
    }

    @Transactional(readOnly = true)
    public List<ShipmentHistoryDto> getMyShipmentHistory(Long shipmentId) {
        Shipment shipment = findOwnedShipment(shipmentId);
        return historyRepository.findByShipmentIdOrderByTimestampAsc(shipment.getId())
                .stream()
                .map(h -> ShipmentHistoryDto.builder()
                        .id(h.getId())
                        .status(h.getStatus())
                        .description(h.getDescription())
                        .timestamp(h.getTimestamp())
                        .build())
                .toList();
    }

    @Transactional(readOnly = true)
    public byte[] downloadMyInvoice(Long shipmentId) {
        Customer customer = resolveCurrentCustomer();
        Long companyId = currentUserService.getCurrentCompanyId();

        Shipment shipment = shipmentRepository.findWithDetailsByIdAndCompanyId(shipmentId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə yük tapılmadı: " + shipmentId));

        if (shipment.getCustomer() == null || !shipment.getCustomer().getId().equals(customer.getId())) {
            throw new AccessDeniedException("Bu yük sizə aid deyil!");
        }
        return invoiceService.generateShipmentInvoice(shipment);
    }

    @Transactional
    public ShipmentResponseDto createOrder(CustomerOrderRequestDto order) {
        Customer customer = resolveCurrentCustomer();

        ShipmentRequestDto req = new ShipmentRequestDto();
        req.setTrackingNumber(null); // Avtomatik generasiya olunur
        req.setIsInternational(order.getIsInternational());
        req.setOrigin(order.getOrigin());
        req.setDestination(order.getDestination());
        req.setWeight(order.getWeight());
        req.setCustomerId(customer.getId());
        req.setLatitude(order.getLatitude());
        req.setLongitude(order.getLongitude());
        req.setTimeWindowStart(order.getTimeWindowStart());
        req.setTimeWindowEnd(order.getTimeWindowEnd());
        req.setPriority(order.getPriority());
        req.setType(order.getType());
        req.setCustomsDeclarationNumber(order.getCustomsDeclarationNumber());

        return shipmentService.createShipment(req);
    }

    private Shipment findOwnedShipment(Long shipmentId) {
        Customer customer = resolveCurrentCustomer();
        Long companyId = currentUserService.getCurrentCompanyId();

        Shipment shipment = shipmentRepository.findByIdAndCompanyId(shipmentId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə yük tapılmadı: " + shipmentId));

        if (shipment.getCustomer() == null || !shipment.getCustomer().getId().equals(customer.getId())) {
            throw new AccessDeniedException("Bu yük sizə aid deyil!");
        }
        return shipment;
    }

    private Customer resolveCurrentCustomer() {
        User currentUser = currentUserService.getCurrentUser();
        Long companyId = currentUserService.getCurrentCompanyId();
        return customerRepository.findByUserIdAndCompanyId(currentUser.getId(), companyId)
                .orElseThrow(() -> new NoSuchElementException("Cari hesaba bağlı müştəri profili tapılmadı!"));
    }
}
