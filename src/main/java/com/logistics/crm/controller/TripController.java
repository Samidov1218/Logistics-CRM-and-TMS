package com.logistics.crm.controller;

import com.logistics.crm.dto.trip.TripAddShipmentsRequestDto;
import com.logistics.crm.dto.trip.TripCostDistributionRequestDto;
import com.logistics.crm.dto.trip.TripRequestDto;
import com.logistics.crm.dto.trip.TripResponseDto;
import com.logistics.crm.dto.trip.TripStatusUpdateRequestDto;
import com.logistics.crm.enums.CostAllocationMethod;
import com.logistics.crm.enums.TripStatus;
import com.logistics.crm.service.TripService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "LTL Reys Konsolidasiyası (Trips / Freight Orders)", description = "Yüklərin birləşdirilməsi, çoxölçülü uyğunluq yoxlanışı və SAP TM Xərc Bölüşdürülməsi")
@RestController
@RequestMapping("/api/trips")
@RequiredArgsConstructor
public class TripController {

    private final TripService tripService;

    @GetMapping
    @Operation(summary = "Şirkətin reyslərini status və axtarış filtri ilə gətirir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<List<TripResponseDto>> getTrips(
            @RequestParam(required = false) TripStatus status,
            @RequestParam(required = false) String search
    ) {
        return ResponseEntity.ok(tripService.getTrips(status, search));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Reysin detallarını, doluluq faizlərini və bağlı yükləri gətirir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<TripResponseDto> getTripById(@PathVariable Long id) {
        return ResponseEntity.ok(tripService.getTripById(id));
    }

    @PostMapping
    @Operation(summary = "Yeni LTL reys yaradır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<TripResponseDto> createTrip(@Valid @RequestBody TripRequestDto request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(tripService.createTrip(request));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Mövcud reysi yeniləyir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<TripResponseDto> updateTrip(
            @PathVariable Long id,
            @Valid @RequestBody TripRequestDto request
    ) {
        return ResponseEntity.ok(tripService.updateTrip(id, request));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Reysi silir və bağlı yüklərin trip bağlantısını təmizləyir (yalnız ADMIN)")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> deleteTrip(@PathVariable Long id) {
        tripService.deleteTrip(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/shipments")
    @Operation(summary = "Yükləri uyğunluq və çoxölçülü tutum yoxlanışı ilə reysə konsolidasiya edir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<TripResponseDto> addShipmentsToTrip(
            @PathVariable Long id,
            @Valid @RequestBody TripAddShipmentsRequestDto request
    ) {
        return ResponseEntity.ok(tripService.addShipmentsToTrip(id, request.getShipmentIds()));
    }

    @DeleteMapping("/{id}/shipments/{shipmentId}")
    @Operation(summary = "Yükü reysdən ayırır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<TripResponseDto> removeShipmentFromTrip(
            @PathVariable Long id,
            @PathVariable Long shipmentId
    ) {
        return ResponseEntity.ok(tripService.removeShipmentFromTrip(id, shipmentId));
    }

    @PostMapping("/{id}/distribute-costs")
    @Operation(summary = "SAP TM Cost Distribution: reysin xərclərini bağlı yüklər arasında seçilmiş üsulla qəpiyinə qədər bölüşdürür")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<TripResponseDto> distributeCosts(
            @PathVariable Long id,
            @RequestBody(required = false) TripCostDistributionRequestDto request
    ) {
        CostAllocationMethod overrideMethod = request != null ? request.getAllocationMethod() : null;
        return ResponseEntity.ok(tripService.distributeCosts(id, overrideMethod));
    }

    @PatchMapping("/{id}/status")
    @Operation(summary = "Reysin statusunu yeniləyir (startedAt / completedAt Clock ilə yazılır)")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<TripResponseDto> updateTripStatus(
            @PathVariable Long id,
            @Valid @RequestBody TripStatusUpdateRequestDto request
    ) {
        return ResponseEntity.ok(tripService.updateTripStatus(id, request.getStatus()));
    }
}
