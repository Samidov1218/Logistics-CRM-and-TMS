package com.logistics.crm.controller;

import com.logistics.crm.dto.meta.EnumMetadataResponseDto;
import com.logistics.crm.enums.Priority;
import com.logistics.crm.enums.Role;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.enums.ShipmentType;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Arrays;

@Tag(name = "UI Metadata (Enums)", description = "Masaüstü interfeysi üçün status, prioritet, növ və rol siyahıları")
@RestController
@RequestMapping("/api/meta")
public class MetadataController {

    @GetMapping("/enums")
    @Operation(summary = "Bütün status, prioritet, sifariş növü və rol siyahılarını Azərbaycan dilində adları ilə qaytarır")
    public ResponseEntity<EnumMetadataResponseDto> getEnums() {
        EnumMetadataResponseDto response = EnumMetadataResponseDto.builder()
                .statuses(Arrays.stream(ShipmentStatus.values())
                        .map(s -> EnumMetadataResponseDto.StatusOption.builder()
                                .code(s.name())
                                .displayName(s.getDisplayName())
                                .internationalOnly(s.isInternationalOnly())
                                .build())
                        .toList())
                .priorities(Arrays.stream(Priority.values())
                        .map(p -> EnumMetadataResponseDto.PriorityOption.builder()
                                .code(p.name())
                                .displayName(p.getDisplayName())
                                .multiplier(p.getMultiplier())
                                .build())
                        .toList())
                .shipmentTypes(Arrays.stream(ShipmentType.values())
                        .map(t -> EnumMetadataResponseDto.SimpleOption.builder()
                                .code(t.name())
                                .displayName(t.getDisplayName())
                                .build())
                        .toList())
                .roles(Arrays.stream(Role.values())
                        .map(r -> EnumMetadataResponseDto.SimpleOption.builder()
                                .code(r.name())
                                .displayName(r.getDisplayName())
                                .build())
                        .toList())
                .build();

        return ResponseEntity.ok(response);
    }
}
