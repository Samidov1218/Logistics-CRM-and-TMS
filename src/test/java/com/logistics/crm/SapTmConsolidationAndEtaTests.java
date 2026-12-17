package com.logistics.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.TachographSession;
import com.logistics.crm.enums.TachographSessionType;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.TachographSessionRepository;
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
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/sap-tm-consolidation-eta-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class SapTmConsolidationAndEtaTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DriverRepository driverRepository;

    @Autowired
    private TachographSessionRepository tachographSessionRepository;

    @Autowired
    private Clock clock;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/sap-tm-consolidation-eta-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void smartDispatchCompatibilityLtlCostDistributionAndLiveAetrEtaShouldWorkWithTenantIsolation() throws Exception {
        String adminAToken = registerCompany("SAP TM Carrier A", "6100000001", "admin@saptmA.az", "pass123");
        String adminBToken = registerCompany("SAP TM Carrier B", "6200000002", "admin@saptmB.az", "pass123");

        createStaff(adminAToken, "disp@saptmA.az", "disp123", "DISPATCHER");
        String dispAToken = login("disp@saptmA.az", "disp123");

        long customerAId = createCustomer(adminAToken, "Bakı Qida & Kimya MMC", "Orxan Vəliyev", "orxan@bqk.az");

        // ============================================================
        // 1. SMART DISPATCH: Volume, Pallets, Reefer, ADR & ADR+Food collision
        // ============================================================
        // Standard driver: no reefer, no ADR, small volume (15 m3) & pallets (5)
        long stdDriverId = createDriver(adminAToken, Map.of(
                "firstName", "Ramil",
                "lastName", "Əliyev",
                "phone", "+994501110001",
                "email", "ramil@saptmA.az",
                "vehiclePlate", "99-ST-101",
                "maxCapacity", 10000.0,
                "maxVolumeM3", 15.0,
                "maxPalletCount", 5,
                "hasRefrigeration", false,
                "adrCertified", false
        ));

        // Specialized driver: Reefer + ADR + full TIR capacity
        long specDriverId = createDriver(adminAToken, Map.of(
                "firstName", "Fərid",
                "lastName", "Həsənov",
                "phone", "+994501110002",
                "email", "farid@saptmA.az",
                "vehiclePlate", "99-SP-202",
                "maxCapacity", 20000.0,
                "maxVolumeM3", 82.0,
                "maxPalletCount", 33,
                "hasRefrigeration", true,
                "adrCertified", true
        ));

        // Shipment requiring Reefer + ADR + 20 m3 + 8 pallets
        long reeferHazmatShipId = createShipment(adminAToken, Map.ofEntries(
                Map.entry("customerId", customerAId),
                Map.entry("origin", "Bakı, Liman"),
                Map.entry("destination", "Sumqayıt, Kimya Parkı"),
                Map.entry("latitude", 40.5897),
                Map.entry("longitude", 49.6686),
                Map.entry("weight", 1500.0),
                Map.entry("volumeM3", 20.0),
                Map.entry("palletCount", 8),
                Map.entry("requiresRefrigeration", true),
                Map.entry("isHazmat", true),
                Map.entry("isFoodGrade", false),
                Map.entry("isInternational", false),
                Map.entry("priority", "HIGH"),
                Map.entry("type", "DELIVERY")
        ));

        MvcResult suggestRes = mockMvc.perform(get("/api/shipments/" + reeferHazmatShipId + "/suggested-drivers")
                        .header("Authorization", "Bearer " + dispAToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode suggestions = objectMapper.readTree(suggestRes.getResponse().getContentAsString(StandardCharsets.UTF_8));

        JsonNode specNode = findDriverSuggestion(suggestions, specDriverId);
        JsonNode stdNode = findDriverSuggestion(suggestions, stdDriverId);

        assertThat(specNode.get("eligible").asBoolean()).isTrue();
        assertThat(specNode.get("remainingVolumeM3").asDouble()).isEqualTo(82.0);
        assertThat(specNode.get("remainingPallets").asInt()).isEqualTo(33);

        assertThat(stdNode.get("eligible").asBoolean()).isFalse();
        String stdReasonsJoined = stdNode.get("ineligibilityReasons").toString();
        assertThat(stdReasonsJoined).contains("Soyuduculu (Reefer)");
        assertThat(stdReasonsJoined).contains("ADR");
        assertThat(stdReasonsJoined).contains("həcm");
        assertThat(stdReasonsJoined).contains("palet");

        // ADR + Food collision test in Smart Dispatch:
        // Assign an active food-grade shipment to specDriver (even though specDriver is ADR certified!)
        long foodShipId = createShipment(adminAToken, Map.ofEntries(
                Map.entry("customerId", customerAId),
                Map.entry("origin", "Bakı"),
                Map.entry("destination", "Xırdalan"),
                Map.entry("latitude", 40.4481),
                Map.entry("longitude", 49.7550),
                Map.entry("weight", 500.0),
                Map.entry("volumeM3", 10.0),
                Map.entry("palletCount", 4),
                Map.entry("isFoodGrade", true),
                Map.entry("isInternational", false)
        ));
        mockMvc.perform(put("/api/shipments/" + foodShipId + "/assign-driver/" + specDriverId)
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk());

        // Now check suggestions for reeferHazmatShipId: specDriver must become INELIGIBLE due to ADR + Food collision
        MvcResult collisionSuggestRes = mockMvc.perform(get("/api/shipments/" + reeferHazmatShipId + "/suggested-drivers")
                        .header("Authorization", "Bearer " + dispAToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode specAfterFood = findDriverSuggestion(
                objectMapper.readTree(collisionSuggestRes.getResponse().getContentAsString(StandardCharsets.UTF_8)), specDriverId
        );
        assertThat(specAfterFood.get("eligible").asBoolean()).isFalse();
        assertThat(specAfterFood.get("remainingVolumeM3").asDouble()).isEqualTo(72.0);
        assertThat(specAfterFood.get("remainingPallets").asInt()).isEqualTo(29);
        assertThat(specAfterFood.get("ineligibilityReasons").toString())
                .contains("Təhlükəli yük (ADR) qida məhsulları ilə eyni nəqliyyat vasitəsində daşına bilməz");

        // ============================================================
        // 2. LTL TRIP CONSOLIDATION & COST DISTRIBUTION (BY_WEIGHT & BY_VOLUME)
        // ============================================================
        long ltlDriverId = createDriver(adminAToken, Map.of(
                "firstName", "Elvin",
                "lastName", "Quliyev",
                "phone", "+994501110003",
                "email", "elvin@saptmA.az",
                "vehiclePlate", "99-LT-303",
                "maxCapacity", 5000.0,
                "maxVolumeM3", 60.0,
                "maxPalletCount", 20,
                "hasRefrigeration", false,
                "adrCertified", true
        ));

        MvcResult tripCreateRes = mockMvc.perform(post("/api/trips")
                        .header("Authorization", "Bearer " + dispAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "title", "Bakı – Gəncə LTL Reys #1",
                                "corridorName", "Bakı → Yevlax → Gəncə",
                                "driverId", ltlDriverId,
                                "allocationMethod", "BY_WEIGHT",
                                "tripCarrierCost", 100.00,
                                "tripFuelCost", 50.00,
                                "tripTollAndOtherCost", 20.00,
                                "notes", "Həftəlik konsolidasiya reysi"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.tripNumber").value(startsWith("TRP-")))
                .andExpect(jsonPath("$.status").value("PLANNED"))
                .andExpect(jsonPath("$.totalTripCost").value(170.00))
                .andReturn();
        long tripId = objectMapper.readTree(tripCreateRes.getResponse().getContentAsString()).get("id").asLong();

        // Create 3 shipments: equal weights (100, 100, 100 -> tests penny remainder 33.33 + 33.33 + 33.34 = 100.00!)
        // and distinct volumes (10.0, 20.0, 30.0 -> total 60.0 m3 = 100% volume utilization!)
        long s1Id = createShipment(adminAToken, Map.ofEntries(
                Map.entry("customerId", customerAId),
                Map.entry("origin", "Bakı"),
                Map.entry("destination", "Yevlax"),
                Map.entry("latitude", 40.6183),
                Map.entry("longitude", 47.1501),
                Map.entry("weight", 100.0),
                Map.entry("volumeM3", 10.0),
                Map.entry("palletCount", 4),
                Map.entry("isFoodGrade", true),
                Map.entry("isInternational", false)
        ));
        long s2Id = createShipment(adminAToken, Map.ofEntries(
                Map.entry("customerId", customerAId),
                Map.entry("origin", "Bakı"),
                Map.entry("destination", "Mingəçevir"),
                Map.entry("latitude", 40.7703),
                Map.entry("longitude", 47.0496),
                Map.entry("weight", 100.0),
                Map.entry("volumeM3", 20.0),
                Map.entry("palletCount", 6),
                Map.entry("isFoodGrade", false),
                Map.entry("isInternational", false)
        ));
        long s3Id = createShipment(adminAToken, Map.ofEntries(
                Map.entry("customerId", customerAId),
                Map.entry("origin", "Bakı"),
                Map.entry("destination", "Gəncə"),
                Map.entry("latitude", 40.6828),
                Map.entry("longitude", 46.3606),
                Map.entry("weight", 100.0),
                Map.entry("volumeM3", 30.0),
                Map.entry("palletCount", 10),
                Map.entry("isFoodGrade", false),
                Map.entry("isInternational", false)
        ));

        // Consolidate all 3 shipments into the trip
        mockMvc.perform(post("/api/trips/" + tripId + "/shipments")
                        .header("Authorization", "Bearer " + dispAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "shipmentIds", List.of(s1Id, s2Id, s3Id)
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.shipmentCount").value(3))
                .andExpect(jsonPath("$.totalWeight").value(300.0))
                .andExpect(jsonPath("$.totalVolumeM3").value(60.0))
                .andExpect(jsonPath("$.totalPallets").value(20))
                .andExpect(jsonPath("$.volumeUtilizationPercent").value(100.0))
                .andExpect(jsonPath("$.palletUtilizationPercent").value(100.0));

        // Verify shipment automatically received tripId and driver
        mockMvc.perform(get("/api/shipments/" + s1Id)
                        .header("Authorization", "Bearer " + dispAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tripId").value(tripId))
                .andExpect(jsonPath("$.driver.id").value(ltlDriverId))
                .andExpect(jsonPath("$.status").value("SCHEDULED"));

        // Attempt to add an ADR shipment onto this trip (which already has food-grade s1) -> MUST fail with 400
        long hazmatConflictShipId = createShipment(adminAToken, Map.ofEntries(
                Map.entry("customerId", customerAId),
                Map.entry("origin", "Bakı"),
                Map.entry("destination", "Gəncə"),
                Map.entry("weight", 50.0),
                Map.entry("volumeM3", 0.0),
                Map.entry("palletCount", 0),
                Map.entry("isHazmat", true),
                Map.entry("isInternational", false)
        ));
        mockMvc.perform(post("/api/trips/" + tripId + "/shipments")
                        .header("Authorization", "Bearer " + dispAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "shipmentIds", List.of(hazmatConflictShipId)
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("ADR")));

        // SAP TM Cost Distribution: BY_WEIGHT (100/300 each, remainder penny reconciliation!)
        MvcResult distWeightRes = mockMvc.perform(post("/api/trips/" + tripId + "/distribute-costs")
                        .header("Authorization", "Bearer " + dispAToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode distWeightJson = objectMapper.readTree(distWeightRes.getResponse().getContentAsString());
        BigDecimal sumCarrierW = BigDecimal.ZERO;
        BigDecimal sumFuelW = BigDecimal.ZERO;
        BigDecimal sumTollW = BigDecimal.ZERO;
        for (JsonNode item : distWeightJson.get("shipments")) {
            sumCarrierW = sumCarrierW.add(item.get("carrierCost").decimalValue());
            sumFuelW = sumFuelW.add(item.get("actualFuelCost").decimalValue());
            sumTollW = sumTollW.add(item.get("tollAndOtherCost").decimalValue());
            // Verify netProfit = totalCost - totalInternalCost
            BigDecimal expectedNet = item.get("totalCost").decimalValue()
                    .subtract(item.get("totalInternalCost").decimalValue());
            assertThat(item.get("netProfit").decimalValue()).isEqualByComparingTo(expectedNet);
        }
        assertThat(sumCarrierW).isEqualByComparingTo("100.00");
        assertThat(sumFuelW).isEqualByComparingTo("50.00");
        assertThat(sumTollW).isEqualByComparingTo("20.00");

        // SAP TM Cost Distribution: BY_VOLUME (10 : 20 : 30 -> 1/6, 2/6, 3/6 of 100.00 = 16.67, 33.33, 50.00)
        MvcResult distVolRes = mockMvc.perform(post("/api/trips/" + tripId + "/distribute-costs")
                        .header("Authorization", "Bearer " + dispAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("allocationMethod", "BY_VOLUME"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.allocationMethod").value("BY_VOLUME"))
                .andReturn();
        JsonNode distVolJson = objectMapper.readTree(distVolRes.getResponse().getContentAsString());
        JsonNode volShipments = distVolJson.get("shipments");
        assertThat(volShipments.get(0).get("carrierCost").decimalValue()).isEqualByComparingTo("16.67");
        assertThat(volShipments.get(1).get("carrierCost").decimalValue()).isEqualByComparingTo("33.33");
        assertThat(volShipments.get(2).get("carrierCost").decimalValue()).isEqualByComparingTo("50.00");

        BigDecimal totalInternalVol = BigDecimal.ZERO;
        for (JsonNode item : volShipments) {
            totalInternalVol = totalInternalVol.add(item.get("totalInternalCost").decimalValue());
        }
        assertThat(totalInternalVol).isEqualByComparingTo("170.00");

        // Status transitions (startedAt / completedAt via Clock)
        mockMvc.perform(patch("/api/trips/" + tripId + "/status")
                        .header("Authorization", "Bearer " + dispAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("status", "IN_TRANSIT"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("IN_TRANSIT"))
                .andExpect(jsonPath("$.startedAt").isNotEmpty());

        // Dispatcher cannot delete trip (ADMIN only)
        mockMvc.perform(delete("/api/trips/" + tripId)
                        .header("Authorization", "Bearer " + dispAToken))
                .andExpect(status().isForbidden());

        // ============================================================
        // 3. PROACTIVE LIVE ETA PREDICTION (Live GPS + AETR mandatory 45m break) + SaaS Isolation
        // ============================================================
        // Create a DRIVER user linked to a driver profile so driver can send live GPS
        createDriverStaff(adminAToken, "eta.driver@saptmA.az", "drv123", "Kamran", "Babayev", "+994509998877", "99-ET-404");
        String etaDriverToken = login("eta.driver@saptmA.az", "drv123");

        Driver etaDriver = driverRepository.findAll().stream()
                .filter(d -> "eta.driver@saptmA.az".equalsIgnoreCase(d.getEmail()))
                .findFirst()
                .orElseThrow();
        Company companyA = etaDriver.getCompany();

        // Driver sends live GPS near Baku (40.4093, 49.8671) moving at 60 km/h
        mockMvc.perform(post("/api/drivers/my/location")
                        .header("Authorization", "Bearer " + etaDriverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 40.4093,
                                "longitude", 49.8671,
                                "speedKmh", 60.0
                        ))))
                .andExpect(status().isOk());

        // Seed an open AETR driving session started 220 minutes ago -> remainingContinuous = 50 min (< ~180 min drive)
        LocalDateTime now = LocalDateTime.now(clock);
        tachographSessionRepository.save(TachographSession.builder()
                .driver(etaDriver)
                .company(companyA)
                .sessionType(TachographSessionType.DRIVING)
                .startedAt(now.minusMinutes(220))
                .build());

        // Destination ~138 km air distance (~180 km road with 1.30 roadFactor) -> ~180 min driving + 45 min AETR break = ~225 min
        // Set deadline to now + 195 minutes: without AETR it would be ON_TRACK, WITH AETR it MUST be WILL_BE_LATE!
        long etaShipId = createShipment(adminAToken, Map.ofEntries(
                Map.entry("customerId", customerAId),
                Map.entry("origin", "Bakı"),
                Map.entry("destination", "Göyçay"),
                Map.entry("latitude", 40.6531),
                Map.entry("longitude", 48.2400),
                Map.entry("weight", 250.0),
                Map.entry("scheduledAt", now.plusMinutes(195).withNano(0).toString()),
                Map.entry("isInternational", false),
                Map.entry("priority", "URGENT")
        ));

        mockMvc.perform(put("/api/shipments/" + etaShipId + "/assign-driver/" + etaDriver.getId())
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk());

        // Check ETA prediction as ADMIN
        MvcResult etaRes = mockMvc.perform(get("/api/shipments/" + etaShipId + "/eta-prediction")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.startPointSource").value("DRIVER_GPS"))
                .andExpect(jsonPath("$.effectiveSpeedKmh").value(60.0))
                .andExpect(jsonPath("$.mandatoryBreakCount").value(1))
                .andExpect(jsonPath("$.mandatoryBreakMinutes").value(45))
                .andExpect(jsonPath("$.riskLevel").value("WILL_BE_LATE"))
                .andReturn();
        JsonNode etaJson = objectMapper.readTree(etaRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(etaJson.get("predictedDelayMinutes").asLong()).isGreaterThan(0L);
        assertThat(etaJson.get("explanation").asText()).contains("AETR fasiləsi");

        // Assigned DRIVER can also view their own shipment ETA prediction
        mockMvc.perform(get("/api/shipments/" + etaShipId + "/eta-prediction")
                        .header("Authorization", "Bearer " + etaDriverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.riskLevel").value("WILL_BE_LATE"));

        // Company-wide proactive delay risks list: WILL_BE_LATE shipment must appear first!
        mockMvc.perform(get("/api/shipments/delay-risks")
                        .header("Authorization", "Bearer " + dispAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].shipmentId").value(etaShipId))
                .andExpect(jsonPath("$[0].riskLevel").value("WILL_BE_LATE"));

        // ============================================================
        // 4. SAAS MULTI-TENANT ISOLATION
        // ============================================================
        mockMvc.perform(get("/api/trips/" + tripId)
                        .header("Authorization", "Bearer " + adminBToken))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/shipments/" + etaShipId + "/eta-prediction")
                        .header("Authorization", "Bearer " + adminBToken))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/shipments/delay-risks")
                        .header("Authorization", "Bearer " + adminBToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        // ADMIN deletes trip -> shipments are detached (tripId becomes null)
        mockMvc.perform(delete("/api/trips/" + tripId)
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/shipments/" + s1Id)
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.tripId").doesNotExist());
    }

    private JsonNode findDriverSuggestion(JsonNode list, long driverId) {
        for (JsonNode item : list) {
            if (item.get("driverId").asLong() == driverId) {
                return item;
            }
        }
        throw new AssertionError("Driver not found in suggestions: " + driverId);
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

    private void createStaff(String adminToken, String email, String password, String role) throws Exception {
        mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", password,
                                "role", role
                        ))))
                .andExpect(status().isCreated());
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
        body.put("maxCapacity", 10000.0);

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

    private long createDriver(String token, Map<String, Object> body) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/drivers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }

    private long createShipment(String token, Map<String, Object> body) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }
}
