package com.logistics.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.logistics.crm.dto.driver.DriverLiveLocationDto;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.enums.DriverLocationStatus;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.service.DriverService;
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
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/driver-live-location-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class DriverLiveLocationIntegrationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DriverRepository driverRepository;

    @Autowired
    private DriverService driverService;

    @Autowired
    private Clock clock;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/driver-live-location-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void driverLiveLocationUpdateValidationStatusesAndTenantIsolationShouldWork() throws Exception {
        String adminAToken = registerCompany("GPS Logistika A", "8100000001", "admin@gpsA.az", "pass123");
        String adminBToken = registerCompany("GPS Logistika B", "8200000002", "admin@gpsB.az", "pass123");

        long driver1Id = createDriverStaff(adminAToken, "Rəşad", "resad@gpsA.az", "drvPass1", "99-GP-101");
        long driver2Id = createDriverStaff(adminAToken, "Orxan", "orxan@gpsA.az", "drvPass2", "99-GP-102");
        String driver1Token = login("resad@gpsA.az", "drvPass1");

        // 1. Başlanğıcda koordinat olmadığı üçün hər iki sürücü OFFLINE olmalıdır
        MvcResult initialLiveRes = mockMvc.perform(get("/api/drivers/live-locations")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode initialList = objectMapper.readTree(initialLiveRes.getResponse().getContentAsString());
        assertThat(initialList.size()).isEqualTo(2);
        for (JsonNode item : initialList) {
            assertThat(item.get("status").asText()).isEqualTo("OFFLINE");
            assertThat(item.get("currentLatitude").isNull()).isTrue();
        }

        // 2. Koordinat və sürət validasiyası (400 Bad Request)
        mockMvc.perform(post("/api/drivers/my/location")
                        .header("Authorization", "Bearer " + driver1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 95.0,
                                "longitude", 49.86
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.latitude").isNotEmpty());

        mockMvc.perform(post("/api/drivers/my/location")
                        .header("Authorization", "Bearer " + driver1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 40.40,
                                "longitude", -185.0
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.longitude").isNotEmpty());

        mockMvc.perform(post("/api/drivers/my/location")
                        .header("Authorization", "Bearer " + driver1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 40.40,
                                "longitude", 49.86,
                                "speedKmh", -10.0
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.speedKmh").isNotEmpty());

        // ADMIN /my/location çağıra bilməz -> 403 Forbidden
        mockMvc.perform(post("/api/drivers/my/location")
                        .header("Authorization", "Bearer " + adminAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 40.40,
                                "longitude", 49.86
                        ))))
                .andExpect(status().isForbidden());

        // 3. Sürücü 1 öz canlı konumunu yeniləyir -> ONLINE
        mockMvc.perform(post("/api/drivers/my/location")
                        .header("Authorization", "Bearer " + driver1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 40.4152,
                                "longitude", 49.8671,
                                "speedKmh", 54.5
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.driverId").value(driver1Id))
                .andExpect(jsonPath("$.currentLatitude").value(40.4152))
                .andExpect(jsonPath("$.currentLongitude").value(49.8671))
                .andExpect(jsonPath("$.currentSpeedKmh").value(54.5))
                .andExpect(jsonPath("$.status").value("ONLINE"))
                .andExpect(jsonPath("$.lastLocationUpdatedAt").isNotEmpty());

        // ADMIN spesifik driverId ilə ONLINE görür
        mockMvc.perform(get("/api/drivers/live-locations")
                        .param("driverId", String.valueOf(driver1Id))
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].status").value("ONLINE"))
                .andExpect(jsonPath("$[0].currentSpeedKmh").value(54.5));

        // 4. Clock ilə 2 dəqiqədən köhnə yenilənmə STALE olmalıdır (sərhəd yoxlanışı + DB testi)
        LocalDateTime now = LocalDateTime.now(clock);
        Driver driver1Entity = driverRepository.findById(driver1Id).orElseThrow();

        // 120 saniyə əvvəl -> hələ ONLINE
        DriverLiveLocationDto at120s = driverService.toLiveLocationDto(driver1Entity, driver1Entity.getLastLocationUpdatedAt().plusSeconds(120));
        assertThat(at120s.getStatus()).isEqualTo(DriverLocationStatus.ONLINE);

        // 121 saniyə əvvəl -> STALE
        DriverLiveLocationDto at121s = driverService.toLiveLocationDto(driver1Entity, driver1Entity.getLastLocationUpdatedAt().plusSeconds(121));
        assertThat(at121s.getStatus()).isEqualTo(DriverLocationStatus.STALE);

        // Bazada 3 dəqiqə əvvələ çəkdikdə HTTP endpoint STALE qaytarmalıdır
        driver1Entity.setLastLocationUpdatedAt(now.minusMinutes(3));
        driverRepository.save(driver1Entity);

        mockMvc.perform(get("/api/drivers/live-locations")
                        .param("driverId", String.valueOf(driver1Id))
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("STALE"))
                .andExpect(jsonPath("$[0].secondsSinceLastUpdate").value(org.hamcrest.Matchers.greaterThanOrEqualTo(175)));

        // Driver 2 hələ də OFFLINE qalır
        mockMvc.perform(get("/api/drivers/live-locations")
                        .param("driverId", String.valueOf(driver2Id))
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].status").value("OFFLINE"));

        // 5. SaaS Multi-tenant izolyasiyası: Şirkət B admini Şirkət A sürücülərini görə bilməz!
        mockMvc.perform(get("/api/drivers/live-locations")
                        .header("Authorization", "Bearer " + adminBToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        mockMvc.perform(get("/api/drivers/live-locations")
                        .param("driverId", String.valueOf(driver1Id))
                        .header("Authorization", "Bearer " + adminBToken))
                .andExpect(status().isNotFound());
    }

    private String registerCompany(String name, String tax, String email, String pass) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/register-company")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", name,
                                "taxNumber", tax,
                                "adminEmail", email,
                                "adminPassword", pass
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("token").asText();
    }

    private long createDriverStaff(String token, String firstName, String email, String password, String plate) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("email", email);
        body.put("password", password);
        body.put("role", "DRIVER");
        body.put("firstName", firstName);
        body.put("lastName", "Sürücü");
        body.put("phone", "0501234567");
        body.put("vehiclePlate", plate);
        body.put("maxCapacity", 1500.0);
        body.put("shiftStart", "00:00:00");
        body.put("shiftEnd", "23:59:59");

        mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated());

        String drvToken = login(email, password);
        MvcResult meRes = mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + drvToken))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(meRes.getResponse().getContentAsString()).get("driverId").asLong();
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
