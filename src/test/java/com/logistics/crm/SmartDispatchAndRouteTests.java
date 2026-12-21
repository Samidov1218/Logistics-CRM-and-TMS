package com.logistics.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/desktop-block3-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class SmartDispatchAndRouteTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/desktop-block3-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void smartDispatchRouteOptimizationDashboardRevenueAndTenantIsolationShouldWork() throws Exception {
        // 1. Register Company A and Company B
        String tokenA = registerCompany("SmartLog A MMC", "6100000001", "admin@smartA.az", "pass123");
        String tokenB = registerCompany("SmartLog B MMC", "6200000002", "admin@smartB.az", "pass123");

        // Configure custom warehouse + internationalFixedFee for Company A
        mockMvc.perform(put("/api/company/settings")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.ofEntries(
                                Map.entry("warehouseName", "Bakı Xüsusi Anbar"),
                                Map.entry("warehouseLatitude", 40.4000),
                                Map.entry("warehouseLongitude", 49.8500),
                                Map.entry("domesticTariffPerKm", 1.00),
                                Map.entry("internationalTariffPerKm", 2.00),
                                Map.entry("internationalFixedFee", 40.00),
                                Map.entry("fuelSurchargeRate", 0.10),
                                Map.entry("minimumCharge", 10.00),
                                Map.entry("roadFactor", 1.25),
                                Map.entry("currency", "AZN"),
                                Map.entry("timezone", "Asia/Baku")
                        ))))
                .andExpect(status().isOk());

        long customerAId = createCustomer(tokenA, "Smart Buyer", "buyer@smartA.az");

        // 2. Create 4 drivers in Company A + 1 driver in Company B
        // Driver 1 (linked to User for /my/optimized-route): 2000 kg capacity
        MvcResult staffD1 = mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "d1@smartA.az",
                                "password", "drv123",
                                "role", "DRIVER",
                                "firstName", "Əli",
                                "lastName", "Birinci",
                                "phone", "0501110001",
                                "vehiclePlate", "99-SM-001",
                                "maxCapacity", 2000.0,
                                "shiftStart", "00:00:00",
                                "shiftEnd", "23:59:59"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long driver1Id = objectMapper.readTree(staffD1.getResponse().getContentAsString()).get("driverId").asLong();
        String driver1Token = login("d1@smartA.az", "drv123");

        // Driver 2: 400 kg capacity (already has 100 kg active load -> 300 kg remaining)
        long driver2Id = createDriver(tokenA, "Vəli", "d2@smartA.az", "99-SM-002", 400.0);
        // Driver 3: Resting via tachograph
        long driver3Id = createDriver(tokenA, "Həsən", "d3@smartA.az", "99-SM-003", 1500.0);
        // Driver 4: Too small capacity (50 kg)
        long driver4Id = createDriver(tokenA, "Səid", "d4@smartA.az", "99-SM-004", 50.0);
        // Company B driver
        createDriver(tokenB, "BetaDriver", "b@smartB.az", "99-SM-999", 5000.0);

        // Put Driver 3 on rest
        mockMvc.perform(put("/api/tachograph/drivers/" + driver3Id + "/start-rest")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk());

        // Give Driver 2 an existing 100 kg shipment
        long existingForD2 = createShipment(tokenA, customerAId, "TRK-D2-EXIST", 100.0, 40.42, 49.86, "NORMAL", false);
        mockMvc.perform(put("/api/shipments/" + existingForD2 + "/assign-driver/" + driver2Id)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk());

        // 3. Test Smart Dispatch on a 150 kg PENDING shipment
        long targetShipId = createShipment(tokenA, customerAId, "TRK-TARGET-150", 150.0, 40.50, 49.90, "NORMAL", false);

        MvcResult suggestRes = mockMvc.perform(get("/api/shipments/" + targetShipId + "/suggested-drivers")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode suggestions = objectMapper.readTree(suggestRes.getResponse().getContentAsString());
        // Only Company A's 4 drivers returned (never Company B's driver!)
        assertThat(suggestions.size()).isEqualTo(4);

        // #1 must be Driver 1 (eligible=true, 0 active, 2000 kg free, highest score)
        assertThat(suggestions.get(0).get("driverId").asLong()).isEqualTo(driver1Id);
        assertThat(suggestions.get(0).get("eligible").asBoolean()).isTrue();
        assertThat(suggestions.get(0).get("remainingCapacity").asDouble()).isEqualTo(2000.0);
        assertThat(suggestions.get(0).get("score").asInt()).isGreaterThan(suggestions.get(1).get("score").asInt());

        // #2 must be Driver 2 (eligible=true, 300 kg remaining, 1 active shipment)
        assertThat(suggestions.get(1).get("driverId").asLong()).isEqualTo(driver2Id);
        assertThat(suggestions.get(1).get("eligible").asBoolean()).isTrue();
        assertThat(suggestions.get(1).get("remainingCapacity").asDouble()).isEqualTo(300.0);
        assertThat(suggestions.get(1).get("activeShipmentsCount").asLong()).isEqualTo(1L);

        // #3 and #4 must be ineligible (Driver 3 resting, Driver 4 capacity insufficient) with reasons!
        assertThat(suggestions.get(2).get("eligible").asBoolean()).isFalse();
        assertThat(suggestions.get(2).get("score").asInt()).isEqualTo(0);
        assertThat(suggestions.get(2).get("ineligibilityReasons").size()).isGreaterThanOrEqualTo(1);
        assertThat(suggestions.get(3).get("eligible").asBoolean()).isFalse();
        assertThat(suggestions.get(3).get("ineligibilityReasons").size()).isGreaterThanOrEqualTo(1);

        // Tenant isolation: Company B gets 404 on Company A's shipment suggestions & driver route
        mockMvc.perform(get("/api/shipments/" + targetShipId + "/suggested-drivers")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/drivers/" + driver1Id + "/optimized-route")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        // 4. Test Route Optimization for Driver 1:
        // Assign 4 active shipments (1 far NORMAL, 1 near NORMAL, 1 slightly farther URGENT, 1 without coordinates)
        // + 1 COMPLETED international shipment (to verify COMPLETED is excluded from route AND Dashboard totalRevenue matches invoice!)
        long farNormalId = createShipment(tokenA, customerAId, "TRK-FAR-NORM", 50.0, 40.6828, 46.3606, "NORMAL", false);
        long nearNormalId = createShipment(tokenA, customerAId, "TRK-NEAR-NORM", 50.0, 40.4300, 49.8600, "NORMAL", false);
        long urgentId = createShipment(tokenA, customerAId, "TRK-URGENT", 50.0, 40.4400, 49.8700, "URGENT", false);
        long noCoordId = createShipment(tokenA, customerAId, "TRK-NOCOORD", 50.0, null, null, "NORMAL", false);

        MvcResult intlShipRes = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "trackingNumber", "TRK-INTL-DONE",
                                "origin", "Bakı",
                                "destination", "Tbilisi",
                                "weight", 100.0,
                                "customerId", customerAId,
                                "latitude", 41.7151,
                                "longitude", 44.8271,
                                "priority", "NORMAL",
                                "isInternational", true
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode intlShip = objectMapper.readTree(intlShipRes.getResponse().getContentAsString());
        long intlDoneId = intlShip.get("id").asLong();
        BigDecimal expectedInvoiceTotal = intlShip.get("totalCost").decimalValue();

        for (long sid : new long[]{farNormalId, nearNormalId, urgentId, noCoordId, intlDoneId}) {
            mockMvc.perform(put("/api/shipments/" + sid + "/assign-driver/" + driver1Id)
                            .header("Authorization", "Bearer " + tokenA))
                    .andExpect(status().isOk());
        }

        // Complete the international shipment
        mockMvc.perform(put("/api/shipments/" + intlDoneId + "/start-route")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/shipments/" + intlDoneId + "/complete-delivery")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "Anar Quliyev"))))
                .andExpect(status().isOk());

        // 5. Verify Dashboard totalRevenue equals full invoice total (freightCost + fuelSurcharge + internationalFee)!
        MvcResult dashRes = mockMvc.perform(get("/api/dashboard").header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andReturn();
        BigDecimal dashboardRev = objectMapper.readTree(dashRes.getResponse().getContentAsString()).get("totalRevenue").decimalValue();
        assertThat(dashboardRev).isEqualByComparingTo(expectedInvoiceTotal);

        // 6. Verify Optimized Route (ADMIN endpoint)
        MvcResult routeRes = mockMvc.perform(get("/api/drivers/" + driver1Id + "/optimized-route")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.startWarehouse.name").value("Bakı Xüsusi Anbar"))
                .andExpect(jsonPath("$.roadFactor").value(1.25))
                .andExpect(jsonPath("$.totalStops").value(3))
                .andExpect(jsonPath("$.unroutableShipments.length()").value(1))
                .andExpect(jsonPath("$.unroutableShipments[0].trackingNumber").value("TRK-NOCOORD"))
                .andReturn();

        JsonNode routeJson = objectMapper.readTree(routeRes.getResponse().getContentAsString());
        JsonNode stops = routeJson.get("stops");
        // First stop must be URGENT, last stop must be far Ganja!
        assertThat(stops.get(0).get("trackingNumber").asText()).isEqualTo("TRK-URGENT");
        assertThat(stops.get(0).get("stopOrder").asInt()).isEqualTo(1);
        assertThat(stops.get(1).get("trackingNumber").asText()).isEqualTo("TRK-NEAR-NORM");
        assertThat(stops.get(2).get("trackingNumber").asText()).isEqualTo("TRK-FAR-NORM");
        assertThat(stops.get(2).get("cumulativeDistanceKm").asDouble())
                .isEqualTo(routeJson.get("totalRouteDistanceKm").asDouble());

        // 7. Verify Driver self-route (/api/drivers/my/optimized-route)
        mockMvc.perform(get("/api/drivers/my/optimized-route")
                        .header("Authorization", "Bearer " + driver1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalStops").value(3))
                .andExpect(jsonPath("$.stops[0].trackingNumber").value("TRK-URGENT"));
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

    private long createCustomer(String token, String name, String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", name,
                                "fullName", name + " Contact",
                                "email", email
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }

    private long createDriver(String token, String firstName, String email, String plate, double maxCapacity) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/drivers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "firstName", firstName,
                                "lastName", "Sürücü",
                                "phone", "0501234567",
                                "email", email,
                                "vehiclePlate", plate,
                                "maxCapacity", maxCapacity,
                                "shiftStart", "00:00:00",
                                "shiftEnd", "23:59:59"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }

    private long createShipment(
            String token, long customerId, String tracking, double weight,
            Double lat, Double lon, String priority, boolean isIntl
    ) throws Exception {
        var payload = new java.util.HashMap<String, Object>();
        payload.put("trackingNumber", tracking);
        payload.put("origin", "Bakı Anbar");
        payload.put("destination", "Təyinat " + tracking);
        payload.put("weight", weight);
        payload.put("customerId", customerId);
        payload.put("priority", priority);
        payload.put("isInternational", isIntl);
        if (lat != null) payload.put("latitude", lat);
        if (lon != null) payload.put("longitude", lon);

        MvcResult res = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(payload)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }
}
