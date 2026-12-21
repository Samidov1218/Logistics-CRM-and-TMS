package com.logistics.crm;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.repository.DriverRepository;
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
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/resting-driver-lock-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class RestingDriverLockAndVisibilityTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DriverRepository driverRepository;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/resting-driver-lock-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void restingDriverShipmentsShouldRemainVisibleWhileMovementAndTransitionsAreLockedUntilEndRest() throws Exception {
        String adminToken = registerCompany("AETR Lock Logistics", "7100000001", "admin@aetrlock.az", "pass123");
        long customerId = createCustomer(adminToken, "Xəzər Market", "Nurlan Əliyev", "nurlan@xezer.az");

        createDriverStaff(adminToken, "driver@aetrlock.az", "drv123", "Tural", "Məmmədov", "+994501112233", "99-AR-777");
        String driverToken = login("driver@aetrlock.az", "drv123");

        Driver driver = driverRepository.findAll().stream()
                .filter(d -> "driver@aetrlock.az".equalsIgnoreCase(d.getEmail()))
                .findFirst()
                .orElseThrow();
        long driverId = driver.getId();

        // Create 2 shipments: s1 will be ON_ROUTE (paused to SERVICING during rest), s2 stays SCHEDULED
        long s1Id = createShipment(adminToken, customerId, "Bakı Anbar", "Sumqayıt", 40.5897, 49.6686);
        long s2Id = createShipment(adminToken, customerId, "Bakı Anbar", "Xırdalan", 40.4481, 49.7550);

        mockMvc.perform(put("/api/shipments/" + s1Id + "/assign-driver/" + driverId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/shipments/" + s2Id + "/assign-driver/" + driverId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        // Start route on s1 -> ON_ROUTE
        mockMvc.perform(put("/api/shipments/" + s1Id + "/start-route")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ON_ROUTE"));

        // Driver shares initial live GPS
        mockMvc.perform(post("/api/drivers/my/location")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 40.4500,
                                "longitude", 49.8000,
                                "speedKmh", 55.0
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resting").value(false));

        // Admin starts AETR rest for driver -> s1 transitions to SERVICING, driver.isResting = true
        mockMvc.perform(put("/api/tachograph/drivers/" + driverId + "/start-rest")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        // (a) Admin & Driver optimized-route MUST still return both active stops (SERVICING + SCHEDULED) and resting=true
        mockMvc.perform(get("/api/drivers/" + driverId + "/optimized-route")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resting").value(true))
                .andExpect(jsonPath("$.totalStops").value(2));

        mockMvc.perform(get("/api/drivers/my/optimized-route")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resting").value(true))
                .andExpect(jsonPath("$.totalStops").value(2));

        // live-locations MUST still return last GPS coordinates and resting=true
        mockMvc.perform(get("/api/drivers/live-locations")
                        .param("driverId", String.valueOf(driverId))
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].resting").value(true))
                .andExpect(jsonPath("$[0].isResting").value(true))
                .andExpect(jsonPath("$[0].currentLatitude").value(40.45));

        // (b) Movement via POST /api/drivers/my/location MUST return 409 Conflict (speed > 0)
        mockMvc.perform(post("/api/drivers/my/location")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 40.4500,
                                "longitude", 49.8000,
                                "speedKmh", 45.0
                        ))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("AETR istirahət")));

        // Movement > 50m with speed = 0 MUST also return 409 Conflict
        mockMvc.perform(post("/api/drivers/my/location")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 40.4600,
                                "longitude", 49.8100,
                                "speedKmh", 0.0
                        ))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("AETR istirahət")));

        // Stationary GPS ping (same spot, speed 0) is allowed
        mockMvc.perform(post("/api/drivers/my/location")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 40.4500,
                                "longitude", 49.8000,
                                "speedKmh", 0.0
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resting").value(true));

        // start-route on SCHEDULED s2 MUST return 409 Conflict while resting
        mockMvc.perform(put("/api/shipments/" + s2Id + "/start-route")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("AETR istirahət")));

        // complete-delivery on SERVICING s1 MUST return 409 Conflict while resting
        mockMvc.perform(put("/api/shipments/" + s1Id + "/complete-delivery")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "Rəşad Məmmədov"))))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message", containsString("AETR istirahət")));

        // (c) Driver ends rest -> everything works again!
        mockMvc.perform(put("/api/tachograph/my/end-rest")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/drivers/" + driverId + "/optimized-route")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resting").value(false))
                .andExpect(jsonPath("$.totalStops").value(2));

        mockMvc.perform(post("/api/drivers/my/location")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 40.4700,
                                "longitude", 49.7900,
                                "speedKmh", 60.0
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resting").value(false));

        mockMvc.perform(put("/api/shipments/" + s2Id + "/start-route")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ON_ROUTE"));

        mockMvc.perform(put("/api/shipments/" + s1Id + "/complete-delivery")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "Rəşad Məmmədov"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));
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

    private long createCustomer(String token, String companyName, String fullName, String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", companyName,
                                "fullName", fullName,
                                "phone", "+994501234567",
                                "email", email
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }

    private long createShipment(
            String token,
            long customerId,
            String origin,
            String destination,
            double lat,
            double lng
    ) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerId", customerId,
                                "origin", origin,
                                "destination", destination,
                                "latitude", lat,
                                "longitude", lng,
                                "weight", 150.0,
                                "isInternational", false,
                                "priority", "HIGH"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }
}
