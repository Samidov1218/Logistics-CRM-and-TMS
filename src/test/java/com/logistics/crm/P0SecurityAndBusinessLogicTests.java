package com.logistics.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.entity.User;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.repository.CompanyRepository;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.repository.UserRepository;
import com.logistics.crm.service.ShipmentService;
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
import java.nio.charset.StandardCharsets;
import java.time.LocalTime;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/p0-test-crm.db",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "app.cors.allowed-origins=http://localhost:3000"
})
class P0SecurityAndBusinessLogicTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private CompanyRepository companyRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private DriverRepository driverRepository;

    @Autowired
    private ShipmentRepository shipmentRepository;

    @Autowired
    private ShipmentService shipmentService;

    @BeforeAll
    static void cleanTestDb() {
        File dbFile = new File("target/p0-test-crm.db");
        if (dbFile.exists()) {
            dbFile.delete();
        }
    }

    @Test
    void corsHeadersShouldBeReturnedForAllowedOrigin() throws Exception {
        mockMvc.perform(options("/api/auth/login")
                        .header("Origin", "http://localhost:3000")
                        .header("Access-Control-Request-Method", "POST"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:3000"));
    }

    @Test
    void overnightShiftCheckShouldWorkCorrectly() {
        LocalTime start = LocalTime.of(22, 0);
        LocalTime end = LocalTime.of(6, 0);

        assertThat(shipmentService.isWithinShift(LocalTime.of(23, 30), start, end)).isTrue();
        assertThat(shipmentService.isWithinShift(LocalTime.of(2, 15), start, end)).isTrue();
        assertThat(shipmentService.isWithinShift(LocalTime.of(12, 0), start, end)).isFalse();

        // Normal daytime shift
        assertThat(shipmentService.isWithinShift(LocalTime.of(14, 0), LocalTime.of(9, 0), LocalTime.of(18, 0))).isTrue();
        assertThat(shipmentService.isWithinShift(LocalTime.of(20, 0), LocalTime.of(9, 0), LocalTime.of(18, 0))).isFalse();
    }

    @Test
    void fullP0SecurityAndBusinessFlow() throws Exception {
        // 1. Register Company
        String adminToken = registerCompany("P0 Express MMC", "1112223334", "admin@p0express.az", "secret123");

        // 2. Create Customer via DTO
        MvcResult customerRes = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "Client Alpha",
                                "fullName", "Əli Məmmədov",
                                "phone", "0501112233",
                                "email", "ali@alpha.az",
                                "address", "Bakı, Yasamal"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long customerId = objectMapper.readTree(customerRes.getResponse().getContentAsString()).get("id").asLong();

        // 3. Create Driver A via StaffService WITH profile details -> @OneToOne auto-created & linked
        MvcResult staffARes = mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "driverA@p0express.az",
                                "password", "pass123",
                                "role", "DRIVER",
                                "firstName", "Ramil",
                                "lastName", "Səmidov",
                                "phone", "0502223344",
                                "vehiclePlate", "99-AA-001",
                                "maxCapacity", 100.0,
                                "shiftStart", "00:00:00",
                                "shiftEnd", "23:59:59"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode staffAJson = objectMapper.readTree(staffARes.getResponse().getContentAsString());
        long driverAId = staffAJson.get("driverId").asLong();
        assertThat(driverAId).isPositive();

        // 4. Create Driver B via StaffService WITHOUT profile details -> nullable, then auto-linked on DriverService.createDriver
        MvcResult staffBRes = mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "driverB@p0express.az",
                                "password", "pass123",
                                "role", "DRIVER"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode staffBJson = objectMapper.readTree(staffBRes.getResponse().getContentAsString());
        assertThat(staffBJson.get("driverId").isNull()).isTrue();
        long userBId = staffBJson.get("id").asLong();

        MvcResult driverBRes = mockMvc.perform(post("/api/drivers")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "firstName", "Salam",
                                "lastName", "Ramazanov",
                                "phone", "0503334455",
                                "email", "driverB@p0express.az",
                                "vehiclePlate", "99-BB-002",
                                "maxCapacity", 500.0,
                                "shiftStart", "00:00:00",
                                "shiftEnd", "23:59:59"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode driverBJson = objectMapper.readTree(driverBRes.getResponse().getContentAsString());
        long driverBId = driverBJson.get("id").asLong();
        assertThat(driverBJson.get("userId").asLong()).isEqualTo(userBId);

        String driverAToken = login("driverA@p0express.az", "pass123");
        String driverBToken = login("driverB@p0express.az", "pass123");

        // 5. DRIVER cannot list all drivers (403)
        mockMvc.perform(get("/api/drivers")
                        .header("Authorization", "Bearer " + driverAToken))
                .andExpect(status().isForbidden());

        // 6. Create NORMAL vs URGENT shipments -> Priority multiplier applied + auto tracking number
        MvcResult normalShipRes = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "origin", "Bakı Anbar",
                                "destination", "Sumqayıt",
                                "weight", 70.0,
                                "customerId", customerId,
                                "latitude", 40.5897,
                                "longitude", 49.6686,
                                "priority", "NORMAL",
                                "isInternational", true
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode normalShip = objectMapper.readTree(normalShipRes.getResponse().getContentAsString());
        long shipment1Id = normalShip.get("id").asLong();
        String autoTracking = normalShip.get("trackingNumber").asText();
        assertThat(autoTracking).startsWith("TRK-");
        double normalCost = normalShip.get("freightCost").asDouble();

        MvcResult urgentShipRes = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "trackingNumber", "TRK-CUSTOM-999",
                                "origin", "Bakı Anbar",
                                "destination", "Sumqayıt",
                                "weight", 50.0,
                                "customerId", customerId,
                                "latitude", 40.5897,
                                "longitude", 49.6686,
                                "priority", "URGENT"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode urgentShip = objectMapper.readTree(urgentShipRes.getResponse().getContentAsString());
        long shipment2Id = urgentShip.get("id").asLong();
        double urgentCost = urgentShip.get("freightCost").asDouble();
        assertThat(urgentCost).isGreaterThan(normalCost);

        // Duplicate tracking rejected
        mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "trackingNumber", "TRK-CUSTOM-999",
                                "origin", "Bakı",
                                "destination", "Gəncə",
                                "weight", 10.0,
                                "customerId", customerId
                        ))))
                .andExpect(status().isBadRequest());

        // Customer with shipments cannot be deleted
        mockMvc.perform(delete("/api/customers/" + customerId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest());

        // 7. Assign Shipment 1 (70kg) to Driver A (maxCapacity 100kg)
        mockMvc.perform(put("/api/shipments/" + shipment1Id + "/assign-driver/" + driverAId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        // 8. IDOR check: Driver B CANNOT view or start Driver A's shipment (403)
        mockMvc.perform(get("/api/shipments/" + shipment1Id)
                        .header("Authorization", "Bearer " + driverBToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/shipments/" + shipment1Id + "/history")
                        .header("Authorization", "Bearer " + driverBToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(put("/api/shipments/" + shipment1Id + "/start-route")
                        .header("Authorization", "Bearer " + driverBToken))
                .andExpect(status().isForbidden());

        // 9. Driver A CAN start route & move to TRANSIT, then self-rest via Tachograph
        mockMvc.perform(put("/api/shipments/" + shipment1Id + "/start-route")
                        .header("Authorization", "Bearer " + driverAToken))
                .andExpect(status().isOk());

        mockMvc.perform(put("/api/shipments/" + shipment1Id + "/status")
                        .param("status", "TRANSIT")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        // Driver A starts self-rest -> shipment moves TRANSIT -> SERVICING
        mockMvc.perform(put("/api/tachograph/my/start-rest")
                        .header("Authorization", "Bearer " + driverAToken))
                .andExpect(status().isOk());

        Shipment afterRest = shipmentRepository.findById(shipment1Id).orElseThrow();
        assertThat(afterRest.getStatus()).isEqualTo(ShipmentStatus.SERVICING);
        assertThat(afterRest.getPreviousStatus()).isEqualTo(ShipmentStatus.TRANSIT);

        // Driver A ends self-rest -> shipment restored to TRANSIT (not ON_ROUTE!)
        mockMvc.perform(put("/api/tachograph/my/end-rest")
                        .header("Authorization", "Bearer " + driverAToken))
                .andExpect(status().isOk());

        Shipment afterEndRest = shipmentRepository.findById(shipment1Id).orElseThrow();
        assertThat(afterEndRest.getStatus()).isEqualTo(ShipmentStatus.TRANSIT);

        // 10. Active weight check includes TRANSIT: Driver A (70kg active, 100kg max) CANNOT take Shipment 2 (50kg -> 120kg > 100kg)
        mockMvc.perform(put("/api/shipments/" + shipment2Id + "/assign-driver/" + driverAId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest());

        // 11. Dashboard counts TRANSIT in inTransitShipments & PENDING in pendingShipments
        mockMvc.perform(get("/api/dashboard")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.inTransitShipments").value(1))
                .andExpect(jsonPath("$.pendingShipments").value(1));

        // 12. Invoice PDF with assigned driver works (NO LazyInitializationException!)
        MvcResult pdfRes = mockMvc.perform(get("/api/shipments/" + shipment1Id + "/invoice")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andReturn();
        byte[] pdfBytes = pdfRes.getResponse().getContentAsByteArray();
        assertThat(new String(pdfBytes, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");

        // 13. Complete Shipment 1, verify cannot delete COMPLETED, CAN delete PENDING Shipment 2 (with history)
        mockMvc.perform(put("/api/shipments/" + shipment1Id + "/complete-delivery")
                        .header("Authorization", "Bearer " + driverAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "Rəşad Məmmədov"))))
                .andExpect(status().isOk());

        mockMvc.perform(delete("/api/shipments/" + shipment1Id)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest());

        mockMvc.perform(delete("/api/shipments/" + shipment2Id)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isNoContent());

        // 14. Deactivated company blocked on existing JWT and on login
        Company company = companyRepository.findByTaxNumber("1112223334").orElseThrow();
        company.setActive(false);
        companyRepository.save(company);

        mockMvc.perform(get("/api/dashboard")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "admin@p0express.az",
                                "password", "secret123"
                        ))))
                .andExpect(status().isForbidden());

        // 15. Deleted user token returns 401 (never 500)
        User driverBUser = userRepository.findByEmail("driverB@p0express.az").orElseThrow();
        Driver driverB = driverRepository.findById(driverBId).orElseThrow();
        driverB.setUser(null);
        driverRepository.save(driverB);
        userRepository.delete(driverBUser);

        mockMvc.perform(get("/api/shipments/my")
                        .header("Authorization", "Bearer " + driverBToken))
                .andExpect(status().isUnauthorized());
    }

    private String registerCompany(String name, String tax, String email, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/register-company")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", name,
                                "taxNumber", tax,
                                "address", "Bakı",
                                "contactPhone", "0500000000",
                                "adminEmail", email,
                                "adminPassword", password
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("token").asText();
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
