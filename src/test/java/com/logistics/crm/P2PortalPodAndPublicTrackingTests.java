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
import java.nio.charset.StandardCharsets;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/p2-portal-pod-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class P2PortalPodAndPublicTrackingTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/p2-portal-pod-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void podPublicTrackingAndCustomerPortalShouldWorkSecurely() throws Exception {
        // 1. Register Company
        MvcResult regRes = mockMvc.perform(post("/api/auth/register-company")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "SilkRoad Cargo",
                                "taxNumber", "8889990001",
                                "adminEmail", "admin@silkroad.az",
                                "adminPassword", "admin123"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String adminToken = objectMapper.readTree(regRes.getResponse().getContentAsString()).get("token").asText();

        // 2. Create 2 customers + Driver
        long customerAId = createCustomer(adminToken, "AzTrade MMC", "Murad Həsənov", "murad@aztrade.az");
        long customerBId = createCustomer(adminToken, "BakuFood MMC", "Leyla Əliyeva", "leyla@bakufood.az");

        MvcResult drvRes = mockMvc.perform(post("/api/drivers")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "firstName", "Fərid",
                                "lastName", "Qasımov",
                                "phone", "0509990011",
                                "email", "ferid@silkroad.az",
                                "vehiclePlate", "99-SR-888",
                                "maxCapacity", 2000.0
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long driverId = objectMapper.readTree(drvRes.getResponse().getContentAsString()).get("id").asLong();

        // 3. Create portal accounts for Customer A & Customer B
        mockMvc.perform(post("/api/customers/" + customerAId + "/portal-account")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("password", "custA123"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.portalUserId").isNumber());

        mockMvc.perform(post("/api/customers/" + customerBId + "/portal-account")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("password", "custB123"))))
                .andExpect(status().isCreated());

        String custAToken = login("murad@aztrade.az", "custA123");
        String custBToken = login("leyla@bakufood.az", "custB123");

        // 4. Customer A checks /api/auth/me -> has customerId & ROLE_CUSTOMER
        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + custAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("CUSTOMER"))
                .andExpect(jsonPath("$.customerId").value(customerAId));

        // Customer A CANNOT access internal company endpoints -> 403
        mockMvc.perform(get("/api/dashboard").header("Authorization", "Bearer " + custAToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/drivers").header("Authorization", "Bearer " + custAToken))
                .andExpect(status().isForbidden());

        // 5. Customer A submits an international order directly from portal
        MvcResult orderARes = mockMvc.perform(post("/api/portal/shipments")
                        .header("Authorization", "Bearer " + custAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "origin", "Bakı, Liman",
                                "destination", "İstanbul, Türkiyə",
                                "weight", 120.0,
                                "latitude", 41.0082,
                                "longitude", 28.9784,
                                "priority", "HIGH",
                                "type", "DELIVERY",
                                "isInternational", true,
                                "customsDeclarationNumber", "CMR-2026-7744"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.customsDeclarationNumber").value("CMR-2026-7744"))
                .andReturn();
        JsonNode orderA = objectMapper.readTree(orderARes.getResponse().getContentAsString());
        long shipmentAId = orderA.get("id").asLong();
        String trackingA = orderA.get("trackingNumber").asText();

        // Customer B submits own order
        MvcResult orderBRes = mockMvc.perform(post("/api/portal/shipments")
                        .header("Authorization", "Bearer " + custBToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "origin", "Bakı",
                                "destination", "Gəncə",
                                "weight", 40.0
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long shipmentBId = objectMapper.readTree(orderBRes.getResponse().getContentAsString()).get("id").asLong();

        // 6. Customer Portal IDOR check: Customer A sees only own shipment, CANNOT access Customer B's shipment (403)
        mockMvc.perform(get("/api/portal/shipments").header("Authorization", "Bearer " + custAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].id").value(shipmentAId));

        mockMvc.perform(get("/api/portal/shipments/" + shipmentBId).header("Authorization", "Bearer " + custAToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/portal/shipments/" + shipmentBId + "/history").header("Authorization", "Bearer " + custAToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/portal/shipments/" + shipmentBId + "/invoice").header("Authorization", "Bearer " + custAToken))
                .andExpect(status().isForbidden());

        // 7. Admin assigns driver, starts route, completes delivery WITH POD!
        mockMvc.perform(put("/api/shipments/" + shipmentAId + "/assign-driver/" + driverId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/shipments/" + shipmentAId + "/start-route")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        mockMvc.perform(put("/api/shipments/" + shipmentAId + "/complete-delivery")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "receiverName", "Mehmet Yılmaz",
                                "deliveryNote", "Anbarda sağlam qəbul edildi",
                                "deliveryPhotoUrl", "https://cdn.silkroad.az/pod/7744.jpg"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.receiverName").value("Mehmet Yılmaz"))
                .andExpect(jsonPath("$.deliveryNote").value("Anbarda sağlam qəbul edildi"))
                .andExpect(jsonPath("$.deliveryPhotoUrl").value("https://cdn.silkroad.az/pod/7744.jpg"))
                .andExpect(jsonPath("$.deliveredAt").isNotEmpty());

        // 8. Customer A downloads own PDF invoice with POD & CMR
        MvcResult invoiceRes = mockMvc.perform(get("/api/portal/shipments/" + shipmentAId + "/invoice")
                        .header("Authorization", "Bearer " + custAToken))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andReturn();
        assertThat(new String(invoiceRes.getResponse().getContentAsByteArray(), 0, 5, StandardCharsets.US_ASCII))
                .isEqualTo("%PDF-");

        // 9. Public Tracking works WITHOUT ANY JWT token & hides sensitive fields!
        MvcResult publicRes = mockMvc.perform(get("/api/public/track/" + trackingA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.trackingNumber").value(trackingA))
                .andExpect(jsonPath("$.carrierCompanyName").value("SilkRoad Cargo"))
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.receiverName").value("Mehmet Yılmaz"))
                .andExpect(jsonPath("$.deliveredAt").isNotEmpty())
                .andExpect(jsonPath("$.history.length()").value(4))
                .andReturn();

        JsonNode publicJson = objectMapper.readTree(publicRes.getResponse().getContentAsString());
        assertThat(publicJson.has("freightCost")).isFalse();
        assertThat(publicJson.has("fuelSurcharge")).isFalse();
        assertThat(publicJson.has("driver")).isFalse();
    }

    private long createCustomer(String token, String companyName, String fullName, String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", companyName,
                                "fullName", fullName,
                                "email", email
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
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
