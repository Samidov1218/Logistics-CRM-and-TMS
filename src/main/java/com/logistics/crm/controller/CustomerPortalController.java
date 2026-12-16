package com.logistics.crm.controller;

import com.logistics.crm.dto.ShipmentHistoryDto;
import com.logistics.crm.dto.ShipmentResponseDto;
import com.logistics.crm.dto.portal.CustomerOrderRequestDto;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.service.CustomerPortalService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "Müştəri Portalı (Customer Portal)", description = "Müştərinin öz yüklərini izləməsi, faktura yükləməsi və yeni sifariş göndərməsi")
@RestController
@RequestMapping("/api/portal")
@RequiredArgsConstructor
@PreAuthorize("hasRole('CUSTOMER')")
public class CustomerPortalController {

    private final CustomerPortalService customerPortalService;

    @GetMapping("/shipments")
    @Operation(summary = "Müştərinin yalnız özünə aid yüklərini gətirir")
    public ResponseEntity<Page<ShipmentResponseDto>> getMyShipments(
            @RequestParam(required = false) ShipmentStatus status,
            Pageable pageable
    ) {
        return ResponseEntity.ok(customerPortalService.getMyShipments(status, pageable));
    }

    @GetMapping("/shipments/{id}")
    @Operation(summary = "Müştərinin öz yükünün detallarını gətirir")
    public ResponseEntity<ShipmentResponseDto> getMyShipmentById(@PathVariable Long id) {
        return ResponseEntity.ok(customerPortalService.getMyShipmentById(id));
    }

    @GetMapping("/shipments/{id}/history")
    @Operation(summary = "Müştərinin öz yükünün marşrut tarixçəsini gətirir")
    public ResponseEntity<List<ShipmentHistoryDto>> getMyShipmentHistory(@PathVariable Long id) {
        return ResponseEntity.ok(customerPortalService.getMyShipmentHistory(id));
    }

    @GetMapping("/shipments/{id}/invoice")
    @Operation(summary = "Müştərinin öz yükünün PDF fakturasını yükləyir")
    public ResponseEntity<byte[]> downloadMyInvoice(@PathVariable Long id) {
        byte[] pdfBytes = customerPortalService.downloadMyInvoice(id);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        headers.setContentDispositionFormData("attachment", "faktura_INV-" + id + ".pdf");
        return ResponseEntity.ok().headers(headers).body(pdfBytes);
    }

    @PostMapping("/shipments")
    @Operation(summary = "Müştərinin portaldan birbaşa yeni yük sifarişi (PENDING) yaratması")
    public ResponseEntity<ShipmentResponseDto> createOrder(@Valid @RequestBody CustomerOrderRequestDto order) {
        return ResponseEntity.status(HttpStatus.CREATED).body(customerPortalService.createOrder(order));
    }
}
