package com.logistics.crm.controller;

import com.logistics.crm.dto.tracking.PublicTrackingResponseDto;
import com.logistics.crm.service.PublicTrackingService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@Tag(name = "İctimai Yük İzləmə (Public Tracking)", description = "Giriş tələb etmədən izləmə nömrəsi ilə kargonun statusunu yoxlamaq")
@RestController
@RequestMapping("/api/public")
@RequiredArgsConstructor
public class PublicTrackingController {

    private final PublicTrackingService publicTrackingService;

    @GetMapping("/track/{trackingNumber}")
    @SecurityRequirements
    @Operation(summary = "İzləmə nömrəsi ilə yükün cari statusunu və marşrut tarixçəsini qaytarır (tokensiz)")
    public ResponseEntity<PublicTrackingResponseDto> trackShipment(
            @PathVariable String trackingNumber,
            @RequestParam(required = false) String taxNumber
    ) {
        return ResponseEntity.ok(publicTrackingService.trackShipment(trackingNumber, taxNumber));
    }
}
