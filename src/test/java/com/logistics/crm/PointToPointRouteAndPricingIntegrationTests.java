package com.logistics.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.logistics.crm.util.DistanceCalculatorUtil;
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
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/point-to-point-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class PointToPointRouteAndPricingIntegrationTests {

    private static final double BAKU_LAT = 40.4093;
    private static final double BAKU_LNG = 49.8671;
    private static final double ROME_LAT = 41.9028;
    private static final double ROME_LNG = 12.4964;
    private static final double BUDAPEST_LAT = 47.4979;
    private static final double BUDAPEST_LNG = 19.0402;
    private static final double VIENNA_LAT = 48.2082;
    private static final double VIENNA_LNG = 16.3738;
    private static final double ISTANBUL_LAT = 41.0082;
    private static final double ISTANBUL_LNG = 28.9784;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/point-to-point-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void pointToPointPricingEtaPickupDeliveryRoutesAndWarehouseFallbackShouldWork() throws Exception {
        String token = registerCompany("EuroTransit PointToPoint", "7300000001", "admin@eurotransit.az", "pass123");

        // Şirkət anbarını Bakıya təyin edirik (roadFactor = 1.30, intl tariff = 2.00 EUR/km)
        mockMvc.perform(put("/api/company/settings")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.ofEntries(
                                Map.entry("warehouseName", "Bakı Mərkəzi Anbar"),
                                Map.entry("warehouseLatitude", BAKU_LAT),
                                Map.entry("warehouseLongitude", BAKU_LNG),
                                Map.entry("domesticTariffPerKm", 1.00),
                                Map.entry("internationalTariffPerKm", 2.00),
                                Map.entry("internationalFixedFee", 50.00),
                                Map.entry("fuelSurchargeRate", 0.10),
                                Map.entry("minimumCharge", 10.00),
                                Map.entry("roadFactor", 1.30),
                                Map.entry("currency", "EUR"),
                                Map.entry("timezone", "Asia/Baku")
                        ))))
                .andExpect(status().isOk());

        long customerId = createCustomer(token, "Italia Cargo SRL", "cargo@italia.it");
        long driver1Id = createDriver(token, "Ramil", "d1@eurotransit.az", "99-EU-101");
        long driver2Id = createDriver(token, "Fərid", "d2@eurotransit.az", "99-EU-202");
        long driver3Id = createDriver(token, "Murad", "d3@eurotransit.az", "99-EU-303");

        // 1. Roma -> Budapeşt qiymət təxmini (estimate) və yük yaradılması Bakıdan yox, Romadan hesablanmalıdır
        double expectedRomeToBudapestKm = BigDecimal.valueOf(
                        DistanceCalculatorUtil.calculateDistance(ROME_LAT, ROME_LNG, BUDAPEST_LAT, BUDAPEST_LNG)
                ).multiply(new BigDecimal("1.30"))
                .setScale(2, RoundingMode.HALF_UP)
                .doubleValue();
        double bakuToBudapestKm = DistanceCalculatorUtil.calculateDistance(BAKU_LAT, BAKU_LNG, BUDAPEST_LAT, BUDAPEST_LNG) * 1.30;

        // Sanity: Roma -> Budapeşt (~1050 km) Bakı -> Budapeşt (~3200+ km)-dən xeyli kiçikdir
        assertThat(expectedRomeToBudapestKm).isLessThan(1300.0);
        assertThat(bakuToBudapestKm).isGreaterThan(3000.0);

        MvcResult estRes = mockMvc.perform(post("/api/shipments/estimate")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "originLatitude", ROME_LAT,
                                "originLongitude", ROME_LNG,
                                "latitude", BUDAPEST_LAT,
                                "longitude", BUDAPEST_LNG,
                                "isInternational", true,
                                "priority", "NORMAL"
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode estJson = objectMapper.readTree(estRes.getResponse().getContentAsString());
        assertThat(estJson.get("distanceKm").asDouble()).isEqualTo(expectedRomeToBudapestKm);

        JsonNode romeBudapestShip = createShipment(
                token, customerId, "TRK-ROM-BUD-1",
                "Roma", "Budapeşt",
                ROME_LAT, ROME_LNG, BUDAPEST_LAT, BUDAPEST_LNG,
                "NORMAL", true
        );
        long s1Id = romeBudapestShip.get("id").asLong();
        assertThat(romeBudapestShip.get("originLatitude").asDouble()).isEqualTo(ROME_LAT);
        assertThat(romeBudapestShip.get("originLongitude").asDouble()).isEqualTo(ROME_LNG);
        assertThat(romeBudapestShip.get("distanceKm").asDouble()).isEqualTo(expectedRomeToBudapestKm);
        assertThat(romeBudapestShip.get("totalCost").decimalValue())
                .isEqualByComparingTo(estJson.get("totalCost").decimalValue());

        // 2A. Sürücü 1: Roma -> Budapeşt + Budapeşt -> İstanbul
        // Gözlənilən marşrut: Roma (Başlanğıc) -> 1. Budapeşt (DELIVERY) -> 2. Budapeşt (PICKUP) -> 3. İstanbul (DELIVERY)
        JsonNode budapestIstanbulShip = createShipment(
                token, customerId, "TRK-BUD-IST-2",
                "Budapeşt", "İstanbul",
                BUDAPEST_LAT, BUDAPEST_LNG, ISTANBUL_LAT, ISTANBUL_LNG,
                "NORMAL", true
        );
        long s2Id = budapestIstanbulShip.get("id").asLong();

        assignDriver(token, s1Id, driver1Id);
        assignDriver(token, s2Id, driver1Id);

        // ETA proqnozu canlı GPS olmadıqda Bakı anbarı yox, Roma (ORIGIN_PICKUP) koordinatını götürməlidir
        mockMvc.perform(get("/api/shipments/" + s1Id + "/eta-prediction")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.startPointSource").value("ORIGIN_PICKUP"))
                .andExpect(jsonPath("$.startLatitude").value(ROME_LAT))
                .andExpect(jsonPath("$.remainingDistanceKm").value(expectedRomeToBudapestKm));

        MvcResult route1Res = mockMvc.perform(get("/api/drivers/" + driver1Id + "/optimized-route")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.startSource").value("ORIGIN_PICKUP"))
                .andExpect(jsonPath("$.startPointName").value("Roma"))
                .andExpect(jsonPath("$.startLatitude").value(ROME_LAT))
                .andExpect(jsonPath("$.startLongitude").value(ROME_LNG))
                .andExpect(jsonPath("$.totalStops").value(3))
                .andReturn();

        JsonNode stops1 = objectMapper.readTree(route1Res.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("stops");
        assertThat(stops1.get(0).get("stopType").asText()).isEqualTo("DELIVERY");
        assertThat(stops1.get(0).get("destination").asText()).isEqualTo("Budapeşt");
        assertThat(stops1.get(0).get("trackingNumber").asText()).isEqualTo("TRK-ROM-BUD-1");

        assertThat(stops1.get(1).get("stopType").asText()).isEqualTo("PICKUP");
        assertThat(stops1.get(1).get("destination").asText()).isEqualTo("Budapeşt");
        assertThat(stops1.get(1).get("trackingNumber").asText()).isEqualTo("TRK-BUD-IST-2");
        assertThat(stops1.get(1).get("legDistanceKm").asDouble()).isEqualTo(0.0);

        assertThat(stops1.get(2).get("stopType").asText()).isEqualTo("DELIVERY");
        assertThat(stops1.get(2).get("destination").asText()).isEqualTo("İstanbul");
        assertThat(stops1.get(2).get("trackingNumber").asText()).isEqualTo("TRK-BUD-IST-2");

        // 2B. Sürücü 2: Roma -> Budapeşt (HIGH) + Vyana -> İstanbul (NORMAL)
        // Gözlənilən marşrut: Roma (Başlanğıc) -> 1. Budapeşt (DELIVERY) -> 2. Vyana (PICKUP) -> 3. İstanbul (DELIVERY)
        JsonNode romeBudD2 = createShipment(
                token, customerId, "TRK-ROM-BUD-D2",
                "Roma", "Budapeşt",
                ROME_LAT, ROME_LNG, BUDAPEST_LAT, BUDAPEST_LNG,
                "HIGH", true
        );
        JsonNode viennaIstD2 = createShipment(
                token, customerId, "TRK-VIE-IST-D2",
                "Vyana", "İstanbul",
                VIENNA_LAT, VIENNA_LNG, ISTANBUL_LAT, ISTANBUL_LNG,
                "NORMAL", true
        );

        assignDriver(token, romeBudD2.get("id").asLong(), driver2Id);
        assignDriver(token, viennaIstD2.get("id").asLong(), driver2Id);

        MvcResult route2Res = mockMvc.perform(get("/api/drivers/" + driver2Id + "/optimized-route")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.startSource").value("ORIGIN_PICKUP"))
                .andExpect(jsonPath("$.startPointName").value("Roma"))
                .andExpect(jsonPath("$.totalStops").value(3))
                .andReturn();

        JsonNode stops2 = objectMapper.readTree(route2Res.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("stops");
        assertThat(stops2.get(0).get("stopType").asText()).isEqualTo("DELIVERY");
        assertThat(stops2.get(0).get("destination").asText()).isEqualTo("Budapeşt");

        assertThat(stops2.get(1).get("stopType").asText()).isEqualTo("PICKUP");
        assertThat(stops2.get(1).get("destination").asText()).isEqualTo("Vyana");

        assertThat(stops2.get(2).get("stopType").asText()).isEqualTo("DELIVERY");
        assertThat(stops2.get(2).get("destination").asText()).isEqualTo("İstanbul");

        // 3. Geriyə uyğunluq: originLatitude/originLongitude boş olan standart yük Bakı anbarından başlamalıdır
        JsonNode standardShip = createShipment(
                token, customerId, "TRK-STD-BAKU",
                "Bakı Mərkəzi Anbar", "Sumqayıt",
                null, null, 40.5897, 49.6686,
                "NORMAL", false
        );
        double expectedBakuSumqayitKm = BigDecimal.valueOf(
                        DistanceCalculatorUtil.calculateDistance(BAKU_LAT, BAKU_LNG, 40.5897, 49.6686)
                ).multiply(new BigDecimal("1.30"))
                .setScale(2, RoundingMode.HALF_UP)
                .doubleValue();
        assertThat(standardShip.get("distanceKm").asDouble()).isEqualTo(expectedBakuSumqayitKm);

        assignDriver(token, standardShip.get("id").asLong(), driver3Id);

        MvcResult route3Res = mockMvc.perform(get("/api/drivers/" + driver3Id + "/optimized-route")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.startSource").value("WAREHOUSE"))
                .andExpect(jsonPath("$.totalStops").value(1))
                .andExpect(jsonPath("$.stops[0].stopType").value("DELIVERY"))
                .andReturn();

        JsonNode route3Json = objectMapper.readTree(route3Res.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(route3Json.get("startPointName").asText()).isEqualTo("Bakı Mərkəzi Anbar");
        assertThat(route3Json.get("startWarehouse").get("name").asText()).isEqualTo("Bakı Mərkəzi Anbar");
        assertThat(route3Json.get("stops").get(0).get("destination").asText()).isEqualTo("Sumqayıt");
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

    private long createDriver(String token, String firstName, String email, String plate) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/drivers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "firstName", firstName,
                                "lastName", "Sürücü",
                                "phone", "+994501234567",
                                "email", email,
                                "vehiclePlate", plate,
                                "maxCapacity", 20000.0,
                                "shiftStart", "00:00:00",
                                "shiftEnd", "23:59:59"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }

    private JsonNode createShipment(
            String token,
            long customerId,
            String tracking,
            String origin,
            String destination,
            Double originLat,
            Double originLng,
            Double destLat,
            Double destLng,
            String priority,
            boolean isInternational
    ) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("trackingNumber", tracking);
        body.put("customerId", customerId);
        body.put("origin", origin);
        body.put("destination", destination);
        body.put("weight", 500.0);
        body.put("priority", priority);
        body.put("isInternational", isInternational);
        if (originLat != null) body.put("originLatitude", originLat);
        if (originLng != null) body.put("originLongitude", originLng);
        if (destLat != null) body.put("latitude", destLat);
        if (destLng != null) body.put("longitude", destLng);

        MvcResult res = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private void assignDriver(String token, long shipmentId, long driverId) throws Exception {
        mockMvc.perform(put("/api/shipments/" + shipmentId + "/assign-driver/" + driverId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
    }
}
