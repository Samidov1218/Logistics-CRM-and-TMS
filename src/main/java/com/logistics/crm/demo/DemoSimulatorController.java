package com.logistics.crm.demo;

import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/demo/simulator")
@RequiredArgsConstructor
@PreAuthorize("hasRole('DRIVER')")
@ConditionalOnProperty(name = "app.demo-simulator.enabled", havingValue = "true", matchIfMissing = true)
public class DemoSimulatorController {

    private final DemoSimulatorService simulatorService;

    @PostMapping("/start")
    @Operation(summary = "Daxil olmuş sürücü üçün yaddaşdaxili (in-memory) demo GPS simulyatorunu başladır")
    @PreAuthorize("hasRole('DRIVER')")
    public ResponseEntity<SimulatorStatusDto> start(@Valid @RequestBody SimulatorStartRequestDto request) {
        return ResponseEntity.ok(simulatorService.start(request));
    }

    @PostMapping("/pause")
    @Operation(summary = "Daxil olmuş sürücünün demo GPS simulyatorunu manual fasiləyə alır")
    @PreAuthorize("hasRole('DRIVER')")
    public ResponseEntity<SimulatorStatusDto> pause() {
        return ResponseEntity.ok(simulatorService.pause());
    }

    @PostMapping("/resume")
    @Operation(summary = "Fasilədə olan demo GPS simulyatorunu qaldığı nöqtədən davam etdirir")
    @PreAuthorize("hasRole('DRIVER')")
    public ResponseEntity<SimulatorStatusDto> resume() {
        return ResponseEntity.ok(simulatorService.resume());
    }

    @PostMapping("/reset")
    @Operation(summary = "Daxil olmuş sürücünün demo GPS simulyator sessiyasını silir və sıfırlayır")
    @PreAuthorize("hasRole('DRIVER')")
    public ResponseEntity<SimulatorStatusDto> reset() {
        return ResponseEntity.ok(simulatorService.reset());
    }

    @GetMapping("/status")
    @Operation(summary = "Daxil olmuş sürücünün demo GPS simulyatorunun cari vəziyyətini qaytarır")
    @PreAuthorize("hasRole('DRIVER')")
    public ResponseEntity<SimulatorStatusDto> status() {
        return ResponseEntity.ok(simulatorService.getStatus());
    }
}
