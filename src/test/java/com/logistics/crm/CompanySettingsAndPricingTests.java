package com.logistics.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.logistics.crm.repository.ShipmentRepository;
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
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/desktop-block2-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class CompanySettingsAndPricingTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ShipmentRepository shipmentRepository;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/desktop-block2-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void companySpecificSettingsEstimateAndHistoricalPriceProtectionShouldWork() throws Exception {
        // 1. Register Company A (Baku / AZN) and Company B (Ganja / EUR)
        String tokenA = registerCompany("Baku Express MMC", "9001001001", "admin@bakuexp.az", "pass123");
        String tokenB = registerCompany("Ganja Trans MMC", "9002002002", "admin@ganjatrans.az", "pass123");

        // Company A sets custom warehouse & domestic/international tariffs + fixed customs fee
        mockMvc.perform(put("/api/company/settings")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.ofEntries(
                                Map.entry("warehouseName", "Bakı Lökbatan Anbar"),
                                Map.entry("warehouseLatitude", 40.3250),
                                Map.entry("warehouseLongitude", 49.7320),
                                Map.entry("domesticTariffPerKm", 1.00),
                                Map.entry("internationalTariffPerKm", 2.50),
                                Map.entry("internationalFixedFee", 50.00),
                                Map.entry("fuelSurchargeRate", 0.10),
                                Map.entry("minimumCharge", 10.00),
                                Map.entry("roadFactor", 1.25),
                                Map.entry("currency", "AZN"),
                                Map.entry("timezone", "Asia/Baku")
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("AZN"))
                .andExpect(jsonPath("$.internationalFixedFee").value(50.00));

        // Company B sets completely different warehouse (Ganja) & EUR tariffs
        mockMvc.perform(put("/api/company/settings")
                        .header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.ofEntries(
                                Map.entry("warehouseName", "Gəncə Logistika Mərkəzi"),
                                Map.entry("warehouseLatitude", 40.6828),
                                Map.entry("warehouseLongitude", 46.3606),
                                Map.entry("domesticTariffPerKm", 2.00),
                                Map.entry("internationalTariffPerKm", 3.00),
                                Map.entry("internationalFixedFee", 100.00),
                                Map.entry("fuelSurchargeRate", 0.15),
                                Map.entry("minimumCharge", 15.00),
                                Map.entry("roadFactor", 1.30),
                                Map.entry("currency", "EUR"),
                                Map.entry("timezone", "Asia/Baku")
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("EUR"));

        // Invalid timezone rejected cleanly
        mockMvc.perform(put("/api/company/settings")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.ofEntries(
                                Map.entry("warehouseName", "Test"),
                                Map.entry("warehouseLatitude", 40.3),
                                Map.entry("warehouseLongitude", 49.7),
                                Map.entry("domesticTariffPerKm", 1.00),
                                Map.entry("internationalTariffPerKm", 2.00),
                                Map.entry("internationalFixedFee", 0.00),
                                Map.entry("fuelSurchargeRate", 0.10),
                                Map.entry("minimumCharge", 5.00),
                                Map.entry("roadFactor", 1.20),
                                Map.entry("currency", "AZN"),
                                Map.entry("timezone", "Mars/Olympus")
                        ))))
                .andExpect(status().isBadRequest());

        // 2. DISPATCHER in Company A can GET settings & POST /estimate, CANNOT PUT settings (403)
        mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "disp@bakuexp.az",
                                "password", "disp123",
                                "role", "DISPATCHER"
                        ))))
                .andExpect(status().isCreated());
        String dispTokenA = login("disp@bakuexp.az", "disp123");

        mockMvc.perform(get("/api/company/settings").header("Authorization", "Bearer " + dispTokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.warehouseName").value("Bakı Lökbatan Anbar"));

        mockMvc.perform(put("/api/company/settings")
                        .header("Authorization", "Bearer " + dispTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.ofEntries(
                                Map.entry("warehouseName", "Hack"),
                                Map.entry("warehouseLatitude", 40.3),
                                Map.entry("warehouseLongitude", 49.7),
                                Map.entry("domesticTariffPerKm", 1.00),
                                Map.entry("internationalTariffPerKm", 2.00),
                                Map.entry("internationalFixedFee", 0.00),
                                Map.entry("fuelSurchargeRate", 0.10),
                                Map.entry("minimumCharge", 5.00),
                                Map.entry("roadFactor", 1.20),
                                Map.entry("currency", "AZN"),
                                Map.entry("timezone", "Asia/Baku")
                        ))))
                .andExpect(status().isForbidden());

        // 3. POST /api/shipments/estimate does NOT persist anything to DB & differs between A and B
        long countBeforeEstimate = shipmentRepository.count();

        MvcResult estDomA = mockMvc.perform(post("/api/shipments/estimate")
                        .header("Authorization", "Bearer " + dispTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 40.5897,
                                "longitude", 49.6686,
                                "isInternational", false,
                                "priority", "NORMAL"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("AZN"))
                .andExpect(jsonPath("$.appliedTariffPerKm").value(1.00))
                .andExpect(jsonPath("$.internationalFee").value(0.00))
                .andReturn();

        MvcResult estIntlA = mockMvc.perform(post("/api/shipments/estimate")
                        .header("Authorization", "Bearer " + dispTokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 41.7151,
                                "longitude", 44.8271,
                                "isInternational", true,
                                "priority", "HIGH"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("AZN"))
                .andExpect(jsonPath("$.appliedTariffPerKm").value(2.50))
                .andExpect(jsonPath("$.internationalFee").value(50.00))
                .andReturn();

        MvcResult estIntlB = mockMvc.perform(post("/api/shipments/estimate")
                        .header("Authorization", "Bearer " + tokenB)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "latitude", 41.7151,
                                "longitude", 44.8271,
                                "isInternational", true,
                                "priority", "HIGH"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("EUR"))
                .andExpect(jsonPath("$.appliedTariffPerKm").value(3.00))
                .andExpect(jsonPath("$.internationalFee").value(100.00))
                .andReturn();

        // Zero rows written by /estimate!
        assertThat(shipmentRepository.count()).isEqualTo(countBeforeEstimate);

        JsonNode estIntlAJson = objectMapper.readTree(estIntlA.getResponse().getContentAsString());
        JsonNode estIntlBJson = objectMapper.readTree(estIntlB.getResponse().getContentAsString());
        assertThat(estIntlAJson.get("distanceKm").asDouble()).isNotEqualTo(estIntlBJson.get("distanceKm").asDouble());

        // 4. Create an international shipment in Company A -> matches estimate exactly + PDF works
        MvcResult custRes = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "Caucasus Import",
                                "fullName", "Anar Rzayev",
                                "email", "anar@caucasus.az"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long customerAId = objectMapper.readTree(custRes.getResponse().getContentAsString()).get("id").asLong();

        MvcResult ship1Res = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "origin", "Bakı",
                                "destination", "Tbilisi",
                                "weight", 250.0,
                                "customerId", customerAId,
                                "latitude", 41.7151,
                                "longitude", 44.8271,
                                "isInternational", true,
                                "priority", "HIGH"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode ship1 = objectMapper.readTree(ship1Res.getResponse().getContentAsString());
        long ship1Id = ship1.get("id").asLong();
        BigDecimal ship1OldTotal = ship1.get("totalCost").decimalValue();
        assertThat(ship1OldTotal).isEqualByComparingTo(estIntlAJson.get("totalCost").decimalValue());
        assertThat(ship1.get("internationalFee").decimalValue()).isEqualByComparingTo("50.00");
        assertThat(ship1.get("currency").asText()).isEqualTo("AZN");

        // PDF invoice works with internationalFee line item
        MvcResult pdfRes = mockMvc.perform(get("/api/shipments/" + ship1Id + "/invoice")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(new String(pdfRes.getResponse().getContentAsByteArray(), 0, 5, StandardCharsets.US_ASCII))
                .isEqualTo("%PDF-");

        // 5. Company A drastically raises tariffs & changes currency to USD -> OLD shipment MUST NOT CHANGE!
        mockMvc.perform(put("/api/company/settings")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.ofEntries(
                                Map.entry("warehouseName", "Bakı Lökbatan Anbar"),
                                Map.entry("warehouseLatitude", 40.3250),
                                Map.entry("warehouseLongitude", 49.7320),
                                Map.entry("domesticTariffPerKm", 9.99),
                                Map.entry("internationalTariffPerKm", 8.00),
                                Map.entry("internationalFixedFee", 300.00),
                                Map.entry("fuelSurchargeRate", 0.20),
                                Map.entry("minimumCharge", 25.00),
                                Map.entry("roadFactor", 1.25),
                                Map.entry("currency", "USD"),
                                Map.entry("timezone", "Asia/Baku")
                        ))))
                .andExpect(status().isOk());

        // Old shipment 1 still has original AZN price & 50.00 fee!
        MvcResult reloadedShip1 = mockMvc.perform(get("/api/shipments/" + ship1Id)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("AZN"))
                .andExpect(jsonPath("$.internationalFee").value(50.00))
                .andReturn();
        assertThat(objectMapper.readTree(reloadedShip1.getResponse().getContentAsString()).get("totalCost").decimalValue())
                .isEqualByComparingTo(ship1OldTotal);

        // New shipment 2 uses the new USD tariff & 300.00 fixed fee!
        MvcResult ship2Res = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "origin", "Bakı",
                                "destination", "Tbilisi",
                                "weight", 250.0,
                                "customerId", customerAId,
                                "latitude", 41.7151,
                                "longitude", 44.8271,
                                "isInternational", true,
                                "priority", "HIGH"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.currency").value("USD"))
                .andExpect(jsonPath("$.internationalFee").value(300.00))
                .andReturn();
        BigDecimal ship2Total = objectMapper.readTree(ship2Res.getResponse().getContentAsString()).get("totalCost").decimalValue();
        assertThat(ship2Total).isGreaterThan(ship1OldTotal);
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
}
