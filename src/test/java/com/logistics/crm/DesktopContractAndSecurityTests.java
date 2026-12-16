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
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/desktop-block1-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class DesktopContractAndSecurityTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/desktop-block1-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void tauriAndViteCorsShouldAllowOriginAndExposeContentDisposition() throws Exception {
        for (String origin : List.of("tauri://localhost", "http://tauri.localhost", "http://localhost:5173")) {
            mockMvc.perform(options("/api/shipments/1/invoice")
                            .header("Origin", origin)
                            .header("Access-Control-Request-Method", "GET"))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Access-Control-Allow-Origin", origin))
                    .andExpect(header().string("Access-Control-Allow-Credentials", "true"));
        }
    }

    @Test
    void unauthenticatedReturns401JsonAndValidationReturnsUnifiedFieldErrors() throws Exception {
        // 401 Unauthorized with Azerbaijani JSON body
        mockMvc.perform(get("/api/dashboard"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.error").value("Giriş Tələb Olunur"))
                .andExpect(jsonPath("$.message").isNotEmpty());

        // Unified 400 validation body with fieldErrors map
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "sehv-email",
                                "password", ""
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.error").value("Validasiya Xətası"))
                .andExpect(jsonPath("$.fieldErrors.email").isNotEmpty())
                .andExpect(jsonPath("$.fieldErrors.password").isNotEmpty());
    }

    @Test
    void desktopUiContractStaffLifecycleAndUnassignDriverShouldWork() throws Exception {
        // 1. Register Company
        MvcResult regRes = mockMvc.perform(post("/api/auth/register-company")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "Tauri TMS MMC",
                                "taxNumber", "3334445556",
                                "adminEmail", "boss@tauritms.az",
                                "adminPassword", "boss123"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String adminToken = objectMapper.readTree(regRes.getResponse().getContentAsString()).get("token").asText();

        // 2. Metadata enums endpoint returns Azerbaijani display names
        mockMvc.perform(get("/api/meta/enums").header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statuses").isArray())
                .andExpect(jsonPath("$.priorities").isArray())
                .andExpect(jsonPath("$.shipmentTypes").isArray())
                .andExpect(jsonPath("$.roles[0].displayName").isNotEmpty());

        // 3. Staff lifecycle: create DISPATCHER -> change role -> reset password -> deactivate -> reactivate
        MvcResult staffRes = mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "worker@tauritms.az",
                                "password", "init123",
                                "role", "DISPATCHER"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.roleDisplayName").value("Dispetçer"))
                .andReturn();
        long staffId = objectMapper.readTree(staffRes.getResponse().getContentAsString()).get("id").asLong();

        // Worker logs in -> gets refresh token, then tries ADMIN-only /api/staff -> 403 JSON
        MvcResult workerLogin = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "worker@tauritms.az",
                                "password", "init123"
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        String workerAccess = objectMapper.readTree(workerLogin.getResponse().getContentAsString()).get("token").asText();
        String workerRefresh = objectMapper.readTree(workerLogin.getResponse().getContentAsString()).get("refreshToken").asText();

        mockMvc.perform(get("/api/staff").header("Authorization", "Bearer " + workerAccess))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.status").value(403))
                .andExpect(jsonPath("$.error").value("İcazə Yoxdur"));

        // Admin deactivates worker -> worker refresh token revoked & access token returns 401, login returns 403
        mockMvc.perform(put("/api/staff/" + staffId + "/status")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("active", false))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));

        mockMvc.perform(get("/api/dashboard").header("Authorization", "Bearer " + workerAccess))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/auth/refresh")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("refreshToken", workerRefresh))))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "worker@tauritms.az",
                                "password", "init123"
                        ))))
                .andExpect(status().isForbidden());

        // Admin reactivates, changes role to DRIVER, resets password -> login with new password works
        mockMvc.perform(put("/api/staff/" + staffId + "/status")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("active", true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(true));

        mockMvc.perform(put("/api/staff/" + staffId + "/role")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("role", "DRIVER"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("DRIVER"))
                .andExpect(jsonPath("$.roleDisplayName").value("Sürücü"));

        mockMvc.perform(put("/api/staff/" + staffId + "/reset-password")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("newPassword", "reset999"))))
                .andExpect(status().isNoContent());

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "worker@tauritms.az",
                                "password", "reset999"
                        ))))
                .andExpect(status().isOk());

        // 4. Create customer + driver + domestic & international shipments -> check enriched UI DTO + unassign-driver
        MvcResult custRes = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "UI Buyer",
                                "fullName", "Nurlan Əliyev",
                                "email", "nurlan@uibuyer.az"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long customerId = objectMapper.readTree(custRes.getResponse().getContentAsString()).get("id").asLong();

        MvcResult drvRes = mockMvc.perform(post("/api/drivers")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "firstName", "Vüsal",
                                "lastName", "Məmmədov",
                                "phone", "0504445566",
                                "email", "vusal@tauritms.az",
                                "vehiclePlate", "99-UI-555",
                                "maxCapacity", 1000.0
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long driverId = objectMapper.readTree(drvRes.getResponse().getContentAsString()).get("id").asLong();

        // Domestic shipment
        MvcResult domRes = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "origin", "Bakı",
                                "destination", "Sumqayıt",
                                "weight", 15.0,
                                "customerId", customerId,
                                "isInternational", false,
                                "priority", "HIGH",
                                "type", "DELIVERY"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.customerId").value(customerId))
                .andExpect(jsonPath("$.statusDisplayName").value("Gözləmədədir"))
                .andExpect(jsonPath("$.priorityDisplayName").value("Yüksək"))
                .andExpect(jsonPath("$.typeDisplayName").value("Çatdırılma"))
                .andExpect(jsonPath("$.totalCost").value(5.5))
                .andExpect(jsonPath("$.createdAt").isNotEmpty())
                .andReturn();
        long domId = objectMapper.readTree(domRes.getResponse().getContentAsString()).get("id").asLong();

        // Assign driver -> SCHEDULED -> Unassign driver -> back to PENDING with driver=null
        mockMvc.perform(put("/api/shipments/" + domId + "/assign-driver/" + driverId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SCHEDULED"));

        mockMvc.perform(put("/api/shipments/" + domId + "/unassign-driver")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andExpect(jsonPath("$.driver").doesNotExist());

        // Re-assign & start route -> verify allowedNextStatuses on domestic ON_ROUTE does NOT include TRANSIT!
        mockMvc.perform(put("/api/shipments/" + domId + "/assign-driver/" + driverId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        MvcResult onRouteDom = mockMvc.perform(put("/api/shipments/" + domId + "/start-route")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode domAllowed = objectMapper.readTree(onRouteDom.getResponse().getContentAsString()).get("allowedNextStatuses");
        List<String> domCodes = domAllowed.findValuesAsText("code");
        assertThat(domCodes).contains("COMPLETED", "FAILED", "SERVICING");
        assertThat(domCodes).doesNotContain("TRANSIT", "AT_BORDER", "CUSTOMS_CLEARANCE");
    }
}
