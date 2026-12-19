package com.logistics.crm;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.logistics.crm.demo.DemoSimulatorService;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.repository.DriverRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.io.File;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/demo-simulator-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "app.demo-simulator.enabled=true",
        "app.demo-simulator.tick-interval-ms=600000"
})
class DemoSimulatorIntegrationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DriverRepository driverRepository;

    @Autowired
    private DemoSimulatorService demoSimulatorService;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/demo-simulator-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @AfterEach
    void clearSessions() {
        demoSimulatorService.clearAllSessions();
    }

    @Test
    void driverSimulatorShouldTickUpdateLocationAutoPauseOnRestAndAutoResumeWhenRestEnds() throws Exception {
        String adminToken = registerCompany("Demo Sim Logistics", "7200000001", "admin@demosim.az", "pass123");
        createDriverStaff(adminToken, "driver1@demosim.az", "drv123", "Kamran", "Əliyev", "+994501110001", "99-DS-101");
        String driverToken = login("driver1@demosim.az", "drv123");

        Driver driver = findDriverByEmail("driver1@demosim.az");
        long driverId = driver.getId();

        List<Map<String, Double>> points = List.of(
                Map.of("lat", 40.4100, "lng", 49.8600),
                Map.of("lat", 40.4200, "lng", 49.8700),
                Map.of("lat", 40.4300, "lng", 49.8800),
                Map.of("lat", 40.4400, "lng", 49.8900)
        );

        // 1. Sürücü simulyatoru başladır
        mockMvc.perform(post("/api/demo/simulator/start")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("points", points))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.enabled").value(true))
                .andExpect(jsonPath("$.state").value("RUNNING"))
                .andExpect(jsonPath("$.currentIndex").value(0))
                .andExpect(jsonPath("$.totalPoints").value(4))
                .andExpect(jsonPath("$.driverResting").value(false));

        // 2. İki dəfə tick() -> nöqtə 0 və nöqtə 1 bazada yenilənməlidir, Admin live-locations-da canlı görməlidir
        demoSimulatorService.tick();
        Driver afterTick1 = driverRepository.findById(driverId).orElseThrow();
        assertThat(afterTick1.getCurrentLatitude()).isEqualTo(40.4100);
        assertThat(afterTick1.getCurrentLongitude()).isEqualTo(49.8600);
        assertThat(afterTick1.getCurrentSpeedKmh()).isEqualTo(DemoSimulatorService.DEFAULT_SPEED_KMH);
        assertThat(afterTick1.getLastLocationUpdatedAt()).isNotNull();

        demoSimulatorService.tick();
        Driver afterTick2 = driverRepository.findById(driverId).orElseThrow();
        assertThat(afterTick2.getCurrentLatitude()).isEqualTo(40.4200);
        assertThat(afterTick2.getCurrentLongitude()).isEqualTo(49.8700);

        mockMvc.perform(get("/api/drivers/live-locations")
                        .param("driverId", String.valueOf(driverId))
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].currentLatitude").value(40.42))
                .andExpect(jsonPath("$[0].currentLongitude").value(49.87))
                .andExpect(jsonPath("$[0].resting").value(false));

        mockMvc.perform(get("/api/demo/simulator/status")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("RUNNING"))
                .andExpect(jsonPath("$.currentIndex").value(2))
                .andExpect(jsonPath("$.totalPoints").value(4));

        // 3. Admin sürücünü AETR istirahətinə salır -> tick() currentIndex-i qoruyaraq AUTO_PAUSED_BY_REST etməlidir
        mockMvc.perform(put("/api/tachograph/drivers/" + driverId + "/start-rest")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        demoSimulatorService.tick();

        mockMvc.perform(get("/api/demo/simulator/status")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("AUTO_PAUSED_BY_REST"))
                .andExpect(jsonPath("$.currentIndex").value(2))
                .andExpect(jsonPath("$.driverResting").value(true));

        Driver whileResting = driverRepository.findById(driverId).orElseThrow();
        assertThat(whileResting.getCurrentLatitude()).isEqualTo(40.4200);
        assertThat(whileResting.getCurrentLongitude()).isEqualTo(49.8700);

        // İstirahətdə olarkən start çağırışı 409 Conflict qaytarmalıdır
        mockMvc.perform(post("/api/demo/simulator/start")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("points", points))))
                .andExpect(status().isConflict());

        // 4. İstirahət bitir -> növbəti tick() avtomatik RUNNING-ə qayıdıb nöqtə 2-yə (40.4300, 49.8800) irəliləməlidir
        mockMvc.perform(put("/api/tachograph/my/end-rest")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk());

        demoSimulatorService.tick();

        Driver afterResumeTick = driverRepository.findById(driverId).orElseThrow();
        assertThat(afterResumeTick.getCurrentLatitude()).isEqualTo(40.4300);
        assertThat(afterResumeTick.getCurrentLongitude()).isEqualTo(49.8800);

        mockMvc.perform(get("/api/demo/simulator/status")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("RUNNING"))
                .andExpect(jsonPath("$.currentIndex").value(3))
                .andExpect(jsonPath("$.driverResting").value(false));

        // 5. Son nöqtəyə çatanda COMPLETED olmalıdır
        demoSimulatorService.tick();

        Driver afterFinalTick = driverRepository.findById(driverId).orElseThrow();
        assertThat(afterFinalTick.getCurrentLatitude()).isEqualTo(40.4400);
        assertThat(afterFinalTick.getCurrentLongitude()).isEqualTo(49.8900);

        mockMvc.perform(get("/api/demo/simulator/status")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("COMPLETED"))
                .andExpect(jsonPath("$.currentIndex").value(4));
    }

    @Test
    void manualPauseShouldNotAutoResumeAfterRestAndStartWithSamePointsShouldContinue() throws Exception {
        String adminToken = registerCompany("Manual Pause Co", "7200000002", "admin@manualpause.az", "pass123");
        createDriverStaff(adminToken, "driver2@manualpause.az", "drv123", "Elvin", "Həsənov", "+994501110002", "99-MP-202");
        String driverToken = login("driver2@manualpause.az", "drv123");

        long driverId = findDriverByEmail("driver2@manualpause.az").getId();

        List<Map<String, Double>> points = List.of(
                Map.of("lat", 40.5000, "lng", 49.9000),
                Map.of("lat", 40.5100, "lng", 49.9100),
                Map.of("lat", 40.5200, "lng", 49.9200)
        );

        mockMvc.perform(post("/api/demo/simulator/start")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("points", points))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("RUNNING"));

        demoSimulatorService.tick();

        // Manual fasilə
        mockMvc.perform(post("/api/demo/simulator/pause")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("PAUSED"))
                .andExpect(jsonPath("$.currentIndex").value(1));

        // İstirahət başlayıb bitsə belə manual PAUSED özbaşına RUNNING olmamalıdır
        mockMvc.perform(put("/api/tachograph/my/start-rest")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk());
        demoSimulatorService.tick();
        mockMvc.perform(put("/api/tachograph/my/end-rest")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk());
        demoSimulatorService.tick();

        mockMvc.perform(get("/api/demo/simulator/status")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("PAUSED"))
                .andExpect(jsonPath("$.currentIndex").value(1));

        // Eyni points ilə start göndərildikdə qaldığı currentIndex (1)-dən davam etməlidir
        mockMvc.perform(post("/api/demo/simulator/start")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("points", points))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("RUNNING"))
                .andExpect(jsonPath("$.currentIndex").value(1));

        demoSimulatorService.tick();
        Driver afterResume = driverRepository.findById(driverId).orElseThrow();
        assertThat(afterResume.getCurrentLatitude()).isEqualTo(40.5100);
        assertThat(afterResume.getCurrentLongitude()).isEqualTo(49.9100);

        // Reset sessiyanı sıfırlamalıdır
        mockMvc.perform(post("/api/demo/simulator/reset")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("IDLE"))
                .andExpect(jsonPath("$.currentIndex").value(0))
                .andExpect(jsonPath("$.totalPoints").value(0));
    }

    @Test
    void adminAndDispatcherShouldReceive403ForbiddenForAllSimulatorEndpoints() throws Exception {
        String adminToken = registerCompany("Role Guard Sim", "7200000003", "admin@roleguard.az", "pass123");
        createDispatcherStaff(adminToken, "dispatcher@roleguard.az", "disp123");
        String dispatcherToken = login("dispatcher@roleguard.az", "disp123");

        String startPayload = objectMapper.writeValueAsString(Map.of(
                "points", List.of(Map.of("lat", 40.4100, "lng", 49.8600))
        ));

        for (String token : List.of(adminToken, dispatcherToken)) {
            mockMvc.perform(post("/api/demo/simulator/start")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(startPayload))
                    .andExpect(status().isForbidden());

            mockMvc.perform(post("/api/demo/simulator/pause")
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());

            mockMvc.perform(post("/api/demo/simulator/resume")
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());

            mockMvc.perform(post("/api/demo/simulator/reset")
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());

            mockMvc.perform(get("/api/demo/simulator/status")
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isForbidden());
        }
    }

    private Driver findDriverByEmail(String email) {
        return driverRepository.findAll().stream()
                .filter(d -> email.equalsIgnoreCase(d.getEmail()))
                .findFirst()
                .orElseThrow();
    }

    private String registerCompany(String name, String taxNumber, String email, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/register-company")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", name,
                                "taxNumber", taxNumber,
                                "adminEmail", email,
                                "adminPassword", password
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("token").asText();
    }

    private void createDriverStaff(
            String adminToken,
            String email,
            String password,
            String firstName,
            String lastName,
            String phone,
            String plate
    ) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("email", email);
        body.put("password", password);
        body.put("role", "DRIVER");
        body.put("firstName", firstName);
        body.put("lastName", lastName);
        body.put("phone", phone);
        body.put("vehiclePlate", plate);
        body.put("maxCapacity", 5000.0);

        mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated());
    }

    private void createDispatcherStaff(String adminToken, String email, String password) throws Exception {
        mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", password,
                                "role", "DISPATCHER"
                        ))))
                .andExpect(status().isCreated());
    }

    private String login(String email, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", password
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("token").asText();
    }
}
