package com.logistics.crm.controller;

import com.logistics.crm.dto.CompleteDeliveryRequestDto;
import com.logistics.crm.dto.ShipmentEstimateRequestDto;
import com.logistics.crm.dto.ShipmentEstimateResponseDto;
import com.logistics.crm.dto.ShipmentFinancialsRequestDto;
import com.logistics.crm.dto.ShipmentHistoryDto;
import com.logistics.crm.dto.ShipmentRequestDto;
import com.logistics.crm.dto.ShipmentResponseDto;
import com.logistics.crm.dto.ShipmentUpdateRequestDto;
import com.logistics.crm.dto.dispatch.EtaPredictionDto;
import com.logistics.crm.dto.dispatch.SuggestedDriverDto;
import com.logistics.crm.enums.Priority;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.enums.ShipmentType;
import com.logistics.crm.service.DeliveryPhotoStorageService;
import com.logistics.crm.service.DispatchOptimizationService;
import com.logistics.crm.service.EtaPredictionService;
import com.logistics.crm.service.ShipmentExportService;
import com.logistics.crm.service.ShipmentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.security.Principal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

@Tag(name = "1. Kargo İdarəetməsi (Shipments)", description = "Yüklərin yaradılması, izlənməsi və sürücü təyinatı əməliyyatları")
@RestController
@RequestMapping("/api/shipments")
@RequiredArgsConstructor
public class ShipmentController {

    private static final MediaType XLSX_MEDIA_TYPE = MediaType.parseMediaType(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    private final ShipmentService shipmentService;
    private final DispatchOptimizationService dispatchOptimizationService;
    private final EtaPredictionService etaPredictionService;
    private final ShipmentExportService shipmentExportService;
    private final Clock clock;

    @Operation(summary = "Yükləri dinamik filtrləmə, axtarış, sıralama və səhifələmə ilə gətirir")
    @GetMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<Page<ShipmentResponseDto>> getAllShipments(
            @RequestParam(required = false) ShipmentStatus status,
            @RequestParam(required = false) Priority priority,
            @RequestParam(required = false) ShipmentType type,
            @RequestParam(required = false) Boolean isInternational,
            @RequestParam(required = false) Long driverId,
            @RequestParam(required = false) Long customerId,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) LocalDateTime createdFrom,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) LocalDateTime createdTo,
            Pageable pageable
    ) {
        return ResponseEntity.ok(shipmentService.getAllShipments(
                status, priority, type, isInternational, driverId, customerId,
                keyword, createdFrom, createdTo, pageable
        ));
    }

    @Operation(summary = "Xüsusi yükü gətirir")
    @GetMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'DRIVER')")
    public ResponseEntity<ShipmentResponseDto> getShipment(@PathVariable Long id) {
        return ResponseEntity.ok(shipmentService.getShipmentById(id));
    }

    @Operation(summary = "Bazaya yazmadan yükün təxmini məsafə və qiymətini hesablayır (şirkətin cari tarifləri ilə)")
    @PostMapping("/estimate")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'CUSTOMER')")
    public ResponseEntity<ShipmentEstimateResponseDto> estimateShipment(
            @Valid @RequestBody ShipmentEstimateRequestDto requestDto
    ) {
        return ResponseEntity.ok(shipmentService.estimateShipment(requestDto));
    }

    @Operation(summary = "Yeni yük qeydiyyatı")
    @PostMapping
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<ShipmentResponseDto> createShipment(@Valid @RequestBody ShipmentRequestDto requestDto) {
        return ResponseEntity.status(HttpStatus.CREATED).body(shipmentService.createShipment(requestDto));
    }

    @Operation(summary = "PENDING və ya SCHEDULED statusundakı yükü redaktə edir və qiyməti yenidən hesablayır")
    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<ShipmentResponseDto> updateShipment(
            @PathVariable Long id,
            @Valid @RequestBody ShipmentUpdateRequestDto requestDto
    ) {
        return ResponseEntity.ok(shipmentService.updateShipment(id, requestDto));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<Void> deleteShipment(@PathVariable Long id) {
        shipmentService.deleteShipment(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/customer/{customerId}")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<List<ShipmentResponseDto>> getShipmentByCustomer(@PathVariable Long customerId) {
        return ResponseEntity.ok(shipmentService.getShipmentsByCustomerId(customerId));
    }

    @GetMapping("/tracking/{trackingNumber}")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'DRIVER')")
    public ResponseEntity<ShipmentResponseDto> getShipmentByTrackingNumber(@PathVariable String trackingNumber) {
        return ResponseEntity.ok(shipmentService.getShipmentByTrackingNumber(trackingNumber));
    }

    @PutMapping("/{id}/status")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<ShipmentResponseDto> updateShipmentStatus(
            @PathVariable Long id,
            @RequestParam String status) {
        return ResponseEntity.ok(shipmentService.updateShipmentStatus(id, status));
    }

    @GetMapping("/my")
    @Operation(summary = "Sürücünün yalnız özünə aid olan yüklərini gətirir")
    @PreAuthorize("hasRole('DRIVER')")
    public ResponseEntity<Page<ShipmentResponseDto>> getMyShipments(
            Principal principal,
            @RequestParam(required = false) ShipmentStatus status,
            Pageable pageable
    ) {
        return ResponseEntity.ok(shipmentService.getMyShipments(principal.getName(), status, pageable));
    }

    @GetMapping("/search")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<List<ShipmentResponseDto>> searchShipments(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String destination) {
        if (status != null) {
            return ResponseEntity.ok(shipmentService.getShipmentsByStatus(status));
        } else if (destination != null) {
            return ResponseEntity.ok(shipmentService.getShipmentsByDestination(destination));
        }
        return ResponseEntity.badRequest().build();
    }

    @GetMapping("/{id}/history")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'DRIVER')")
    public ResponseEntity<List<ShipmentHistoryDto>> getShipmentHistory(@PathVariable Long id) {
        return ResponseEntity.ok(shipmentService.getShipmentHistory(id));
    }

    @GetMapping("/delay-risks")
    @Operation(summary = "Şirkətin bütün aktiv yükləri üzrə proaktiv canlı ETA və gecikmə riski proqnozlarını qaytarır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<List<EtaPredictionDto>> getDelayRisks() {
        return ResponseEntity.ok(etaPredictionService.getCompanyDelayRisks());
    }

    @GetMapping("/{id}/eta-prediction")
    @Operation(summary = "Yük üçün canlı GPS + yol əmsalı + AETR taxoqraf əsaslı ETA və gecikmə riski proqnozu")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'DRIVER')")
    public ResponseEntity<EtaPredictionDto> getEtaPrediction(@PathVariable Long id) {
        return ResponseEntity.ok(etaPredictionService.getEtaPrediction(id));
    }

    @GetMapping("/{id}/suggested-drivers")
    @Operation(summary = "Smart Dispatch: yük üçün cari şirkətin ən uyğun sürücülərini xal və səbəblərlə sıralayır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<List<SuggestedDriverDto>> getSuggestedDrivers(@PathVariable Long id) {
        return ResponseEntity.ok(dispatchOptimizationService.suggestDriversForShipment(id));
    }

    @PutMapping("/{id}/assign-driver/{driverId}")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<ShipmentResponseDto> assignDriver(
            @PathVariable Long id,
            @PathVariable Long driverId) {
        return ResponseEntity.ok(shipmentService.assignDriver(id, driverId));
    }

    @PutMapping("/{id}/unassign-driver")
    @Operation(summary = "SCHEDULED statusundakı yükdən sürücünü ayırır və yükü PENDING-ə qaytarır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<ShipmentResponseDto> unassignDriver(@PathVariable Long id) {
        return ResponseEntity.ok(shipmentService.unassignDriver(id));
    }

    @PutMapping("/{id}/start-route")
    @Operation(summary = "Sürücü yola çıxır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'DRIVER')")
    public ResponseEntity<ShipmentResponseDto> startRoute(@PathVariable Long id) {
        return ResponseEntity.ok(shipmentService.startRoute(id));
    }

    @PutMapping("/{id}/complete-delivery")
    @Operation(summary = "Çatdırılmanı tamamlayır (təhvil alanın ad/soyadı daxil olmaqla POD məlumatları məcburidir)")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'DRIVER')")
    public ResponseEntity<ShipmentResponseDto> completeDelivery(
            @PathVariable Long id,
            @Valid @RequestBody(required = false) CompleteDeliveryRequestDto podRequest
    ) {
        return ResponseEntity.ok(shipmentService.completeDelivery(id, podRequest));
    }

    @PostMapping(value = "/{id}/delivery-photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Çatdırılma sübutu (POD) üçün şəkil yükləyir (JPEG, PNG, WEBP, max 5MB)")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'DRIVER')")
    public ResponseEntity<ShipmentResponseDto> uploadDeliveryPhoto(
            @PathVariable Long id,
            @RequestParam("file") MultipartFile file
    ) {
        return ResponseEntity.ok(shipmentService.uploadDeliveryPhoto(id, file));
    }

    @GetMapping("/{id}/delivery-photo")
    @Operation(summary = "Yükün yüklənmiş çatdırılma sübutu (POD) şəklini şirkət izolyasiyası ilə qaytarır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'DRIVER', 'CUSTOMER')")
    public ResponseEntity<byte[]> getDeliveryPhoto(@PathVariable Long id) {
        DeliveryPhotoStorageService.LoadedPhoto photo = shipmentService.getDeliveryPhoto(id);
        return ResponseEntity.ok()
                .contentType(photo.mediaType())
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=3600")
                .body(photo.bytes());
    }

    @PutMapping("/{id}/financials")
    @Operation(summary = "Yükün daxili maya dəyəri xərclərini (daşıyıcı, faktiki yanacaq, yol/gömrük) yeniləyir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<ShipmentResponseDto> updateShipmentFinancials(
            @PathVariable Long id,
            @Valid @RequestBody ShipmentFinancialsRequestDto request
    ) {
        return ResponseEntity.ok(shipmentService.updateShipmentFinancials(id, request));
    }

    @PostMapping("/{id}/waiting/start")
    @Operation(summary = "Boşdayanma (Demurrage / Detention) gözləmə taymerini başladır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'DRIVER')")
    public ResponseEntity<ShipmentResponseDto> startWaiting(@PathVariable Long id) {
        return ResponseEntity.ok(shipmentService.startWaiting(id));
    }

    @PostMapping("/{id}/waiting/stop")
    @Operation(summary = "Boşdayanma (Demurrage / Detention) taymerini dayandırır və cəriməni hesablayır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'DRIVER')")
    public ResponseEntity<ShipmentResponseDto> stopWaiting(@PathVariable Long id) {
        return ResponseEntity.ok(shipmentService.stopWaiting(id));
    }

    @PutMapping("/{id}/fail-delivery")
    @Operation(summary = "Çatdırılmanın uğursuz olması")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER', 'DRIVER')")
    public ResponseEntity<ShipmentResponseDto> failDelivery(
            @PathVariable Long id,
            @RequestParam String reason) {
        return ResponseEntity.ok(shipmentService.failDelivery(id, reason));
    }

    @GetMapping("/export")
    @Operation(summary = "Yükləri CSV (default) və ya Excel .xlsx (format=xlsx) faylı kimi yükləyir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<byte[]> exportShipments(
            @RequestParam(required = false) ShipmentStatus status,
            @RequestParam(required = false) Boolean isInternational,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false, defaultValue = "csv") String format
    ) {
        if ("xlsx".equalsIgnoreCase(format) || "excel".equalsIgnoreCase(format)) {
            return buildExcelExportResponse(status, isInternational, from, to);
        }

        byte[] csvBytes = shipmentExportService.exportShipmentsCsv(status, isInternational, from, to);
        String filename = "yukler_" + LocalDate.now(clock) + ".csv";

        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.CONTENT_TYPE, "text/csv; charset=UTF-8");
        headers.setContentDispositionFormData("attachment", filename);

        return ResponseEntity.ok()
                .headers(headers)
                .body(csvBytes);
    }

    @GetMapping("/export/excel")
    @Operation(summary = "Yükləri real Excel (.xlsx) faylı kimi yükləyir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<byte[]> exportShipmentsExcel(
            @RequestParam(required = false) ShipmentStatus status,
            @RequestParam(required = false) Boolean isInternational,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to
    ) {
        return buildExcelExportResponse(status, isInternational, from, to);
    }

    private ResponseEntity<byte[]> buildExcelExportResponse(
            ShipmentStatus status,
            Boolean isInternational,
            LocalDate from,
            LocalDate to
    ) {
        byte[] xlsxBytes = shipmentExportService.exportShipmentsExcel(status, isInternational, from, to);
        String filename = "yukler_" + LocalDate.now(clock) + ".xlsx";

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(XLSX_MEDIA_TYPE);
        headers.setContentDispositionFormData("attachment", filename);

        return ResponseEntity.ok()
                .headers(headers)
                .body(xlsxBytes);
    }

    @GetMapping("/{id}/invoice")
    @Operation(summary = "Yükün rəsmi fakturasını (PDF) yükləyir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<byte[]> downloadInvoice(@PathVariable Long id) {
        byte[] pdfBytes = shipmentService.generateInvoice(id);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_PDF);
        headers.setContentDispositionFormData("attachment", "faktura_INV-" + id + ".pdf");

        return ResponseEntity.ok()
                .headers(headers)
                .body(pdfBytes);
    }
}