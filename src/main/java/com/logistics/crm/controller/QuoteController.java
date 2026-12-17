package com.logistics.crm.controller;

import com.logistics.crm.dto.ShipmentResponseDto;
import com.logistics.crm.dto.quote.PipelineSummaryDto;
import com.logistics.crm.dto.quote.QuoteStageUpdateRequestDto;
import com.logistics.crm.dto.quote.SalesQuoteRequestDto;
import com.logistics.crm.dto.quote.SalesQuoteResponseDto;
import com.logistics.crm.enums.QuoteStage;
import com.logistics.crm.service.SalesQuoteService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "Satış Borusu (Pipeline CRM)", description = "Təkliflərin (Quotes) idarə edilməsi, paslanma SLA, gəlir proqnozu və yükə çevrilməsi")
@RestController
@RequestMapping("/api/quotes")
@RequiredArgsConstructor
public class QuoteController {

    private final SalesQuoteService salesQuoteService;

    @GetMapping
    @Operation(summary = "Satış təkliflərini mərhələ və axtarış filtri ilə gətirir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<List<SalesQuoteResponseDto>> getQuotes(
            @RequestParam(required = false) QuoteStage stage,
            @RequestParam(required = false) String search
    ) {
        return ResponseEntity.ok(salesQuoteService.getQuotes(stage, search));
    }

    @GetMapping("/pipeline-summary")
    @Operation(summary = "Satış borusunun mərhələlər üzrə yekunu, gözlənilən gəlir proqnozu (weightedForecast) və paslanma statistikası")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<PipelineSummaryDto> getPipelineSummary() {
        return ResponseEntity.ok(salesQuoteService.getPipelineSummary());
    }

    @GetMapping("/{id}")
    @Operation(summary = "Təklifin detallarını gətirir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<SalesQuoteResponseDto> getQuoteById(@PathVariable Long id) {
        return ResponseEntity.ok(salesQuoteService.getQuoteById(id));
    }

    @PostMapping
    @Operation(summary = "Yeni satış təklifi yaradır")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<SalesQuoteResponseDto> createQuote(@Valid @RequestBody SalesQuoteRequestDto request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(salesQuoteService.createQuote(request));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Mövcud təklifi yeniləyir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<SalesQuoteResponseDto> updateQuote(
            @PathVariable Long id,
            @Valid @RequestBody SalesQuoteRequestDto request
    ) {
        return ResponseEntity.ok(salesQuoteService.updateQuote(id, request));
    }

    @PatchMapping("/{id}/stage")
    @Operation(summary = "Təklifin mərhələsini dəyişir, stageUpdatedAt yeniləyir və default qazanma ehtimalını tətbiq edir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<SalesQuoteResponseDto> updateStage(
            @PathVariable Long id,
            @Valid @RequestBody QuoteStageUpdateRequestDto request
    ) {
        return ResponseEntity.ok(salesQuoteService.updateStage(id, request));
    }

    @PostMapping("/{id}/convert-to-shipment")
    @Operation(summary = "Təklifi 1 kliklə real yük sifarişinə (Shipment) çevirir və mərhələni WON edir")
    @PreAuthorize("hasAnyRole('ADMIN', 'DISPATCHER')")
    public ResponseEntity<ShipmentResponseDto> convertToShipment(@PathVariable Long id) {
        return ResponseEntity.status(HttpStatus.CREATED).body(salesQuoteService.convertToShipment(id));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Təklifi silir (yalnız ADMIN)")
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<Void> deleteQuote(@PathVariable Long id) {
        salesQuoteService.deleteQuote(id);
        return ResponseEntity.noContent().build();
    }
}
