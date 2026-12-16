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
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/p2-crud-refresh-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class P2CrudSearchAndRefreshTokenTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/p2-crud-refresh-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void refreshTokenRotationLogoutProfileAndPasswordChangeShouldWork() throws Exception {
        // 1. Register returns both access token and refreshToken
        MvcResult regRes = mockMvc.perform(post("/api/auth/register-company")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "Refresh Logistics MMC",
                                "taxNumber", "7778889990",
                                "adminEmail", "boss@refresh.az",
                                "adminPassword", "oldpass123"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.refreshToken").isNotEmpty())
                .andReturn();

        JsonNode regJson = objectMapper.readTree(regRes.getResponse().getContentAsString());
        String accessToken = regJson.get("token").asText();
        String refreshToken1 = regJson.get("refreshToken").asText();

        // 2. /api/auth/me requires auth -> 401 Unauthorized when no token
        mockMvc.perform(get("/api/auth/me"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + accessToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("boss@refresh.az"))
                .andExpect(jsonPath("$.role").value("ADMIN"))
                .andExpect(jsonPath("$.companyName").value("Refresh Logistics MMC"));

        // 3. Refresh token rotation -> issues refreshToken2, revokes refreshToken1
        MvcResult refreshRes = mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("refreshToken", refreshToken1))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty())
                .andExpect(jsonPath("$.refreshToken").isNotEmpty())
                .andReturn();

        JsonNode refreshJson = objectMapper.readTree(refreshRes.getResponse().getContentAsString());
        String accessToken2 = refreshJson.get("token").asText();
        String refreshToken2 = refreshJson.get("refreshToken").asText();
        assertThat(refreshToken2).isNotEqualTo(refreshToken1);

        // Reusing old refreshToken1 -> 401 Unauthorized
        mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("refreshToken", refreshToken1))))
                .andExpect(status().isUnauthorized());

        // 4. Change password -> revokes refreshToken2
        mockMvc.perform(put("/api/auth/change-password")
                        .header("Authorization", "Bearer " + accessToken2)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentPassword", "oldpass123",
                                "newPassword", "newpass456"
                        ))))
                .andExpect(status().isNoContent());

        // refreshToken2 is now revoked -> 401
        mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("refreshToken", refreshToken2))))
                .andExpect(status().isUnauthorized());

        // Login with new password works, then logout revokes the new refresh token
        MvcResult loginRes = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "boss@refresh.az",
                                "password", "newpass456"
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        String refreshToken3 = objectMapper.readTree(loginRes.getResponse().getContentAsString()).get("refreshToken").asText();

        mockMvc.perform(post("/api/auth/logout")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("refreshToken", refreshToken3))))
                .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("refreshToken", refreshToken3))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void fullCrudPaginationAndDynamicShipmentSearchShouldWork() throws Exception {
        MvcResult regRes = mockMvc.perform(post("/api/auth/register-company")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "Crud Search Express",
                                "taxNumber", "4445556661",
                                "adminEmail", "admin@crudsearch.az",
                                "adminPassword", "secret123"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String token = objectMapper.readTree(regRes.getResponse().getContentAsString()).get("token").asText();

        // 1. Company GET & PUT /api/company/me
        mockMvc.perform(get("/api/company/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Crud Search Express"));

        mockMvc.perform(put("/api/company/me")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "Crud Search Express Updated",
                                "address", "Bakı, Xətai",
                                "contactEmail", "info@crudsearch.az",
                                "contactPhone", "+994501112233"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Crud Search Express Updated"))
                .andExpect(jsonPath("$.address").value("Bakı, Xətai"));

        // 2. Customer Create, PUT update, paged search
        MvcResult custRes = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "Old Corp",
                                "fullName", "Orxan Əliyev",
                                "email", "orxan@old.az"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long customerId = objectMapper.readTree(custRes.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(put("/api/customers/" + customerId)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "AzərMarket MMC",
                                "fullName", "Orxan Əliyev",
                                "phone", "0559998877",
                                "email", "orxan@azermarket.az",
                                "address", "Gəncə"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.companyName").value("AzərMarket MMC"));

        mockMvc.perform(get("/api/customers")
                        .param("search", "AzərMarket")
                        .param("page", "0")
                        .param("size", "10")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].email").value("orxan@azermarket.az"));

        // 3. Driver Create, PUT update, paged search, DELETE unused driver
        MvcResult d1Res = mockMvc.perform(post("/api/drivers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "firstName", "Rəşad",
                                "lastName", "Həsənov",
                                "phone", "0501234567",
                                "email", "reshad@crudsearch.az",
                                "vehiclePlate", "99-CS-101",
                                "maxCapacity", 1000.0
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long driver1Id = objectMapper.readTree(d1Res.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(put("/api/drivers/" + driver1Id)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "firstName", "Rəşad",
                                "lastName", "Həsənov",
                                "phone", "0507654321",
                                "email", "reshad@crudsearch.az",
                                "vehiclePlate", "99-CS-202",
                                "maxCapacity", 2500.0
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.vehiclePlate").value("99-CS-202"))
                .andExpect(jsonPath("$.maxCapacity").value(2500.0));

        mockMvc.perform(get("/api/drivers")
                        .param("search", "99-CS-202")
                        .param("resting", "false")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1));

        // 4. Create 2 shipments, update one via PUT (recalculates freightCost), test dynamic multi-filter GET /api/shipments
        MvcResult s1Res = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "trackingNumber", "TRK-SRCH-1",
                                "origin", "Bakı",
                                "destination", "Gəncə Mərkəz",
                                "weight", 30.0,
                                "customerId", customerId,
                                "priority", "NORMAL",
                                "isInternational", false,
                                "type", "DELIVERY"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long shipment1Id = objectMapper.readTree(s1Res.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "trackingNumber", "TRK-SRCH-2",
                                "origin", "Bakı",
                                "destination", "Tbilisi, Gürcüstan",
                                "weight", 80.0,
                                "customerId", customerId,
                                "latitude", 41.7151,
                                "longitude", 44.8271,
                                "priority", "URGENT",
                                "isInternational", true,
                                "type", "DELIVERY"
                        ))))
                .andExpect(status().isCreated());

        // Update shipment1 -> change destination & priority to HIGH + add coordinates -> freightCost increases
        mockMvc.perform(put("/api/shipments/" + shipment1Id)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "origin", "Bakı Anbar",
                                "destination", "Sumqayıt Sənaye",
                                "weight", 35.0,
                                "latitude", 40.5897,
                                "longitude", 49.6686,
                                "priority", "HIGH",
                                "type", "DELIVERY",
                                "isInternational", false
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.destination").value("Sumqayıt Sənaye"))
                .andExpect(jsonPath("$.priority").value("HIGH"))
                .andExpect(jsonPath("$.distanceKm").isNumber());

        // Multi-filter dynamic search: international=true + priority=URGENT + keyword="Tbilisi"
        mockMvc.perform(get("/api/shipments")
                        .param("isInternational", "true")
                        .param("priority", "URGENT")
                        .param("keyword", "tbilisi")
                        .param("customerId", String.valueOf(customerId))
                        .param("sort", "freightCost,desc")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].trackingNumber").value("TRK-SRCH-2"));

        // Delete driver1 (no shipments assigned -> succeeds)
        mockMvc.perform(delete("/api/drivers/" + driver1Id)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
    }
}
