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
        "spring.datasource.url=jdbc:sqlite:target/p1-mt-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class MultiTenantIsolationIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/p1-mt-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void companyBShouldBeCompletelyIsolatedFromCompanyAData() throws Exception {
        String tokenA = registerCompany("Tenant Alpha MMC", "1000000001", "admin@alpha.az", "pass123");
        String tokenB = registerCompany("Tenant Beta MMC", "2000000002", "admin@beta.az", "pass123");

        // Company A creates Customer, Driver, Staff, Shipment
        long customerAId = createCustomer(tokenA, "Alpha Buyer", "a@buyer.az");
        long driverAId = createDriver(tokenA, "driverA@alpha.az", "99-MT-100");
        long staffAId = createStaff(tokenA, "disp@alpha.az", "DISPATCHER");
        long shipmentAId = createShipment(tokenA, customerAId, "TRK-SHARED-001");

        // Company B can reuse SAME vehiclePlate & SAME trackingNumber (tenant-scoped uniqueness!)
        long customerBId = createCustomer(tokenB, "Beta Buyer", "b@buyer.az");
        long driverBId = createDriver(tokenB, "driverB@beta.az", "99-MT-100");
        long shipmentBId = createShipment(tokenB, customerBId, "TRK-SHARED-001");
        assertThat(driverBId).isNotEqualTo(driverAId);
        assertThat(shipmentBId).isNotEqualTo(shipmentAId);

        // Company B CANNOT access Company A's resources
        mockMvc.perform(get("/api/customers/" + customerAId).header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/customers/" + customerAId).header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/drivers/" + driverAId).header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/shipments/" + shipmentAId).header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/shipments/" + shipmentAId + "/history").header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/shipments/" + shipmentAId + "/invoice").header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());
        mockMvc.perform(put("/api/shipments/" + shipmentAId + "/assign-driver/" + driverBId).header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/shipments/" + shipmentAId).header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        mockMvc.perform(delete("/api/staff/" + staffAId).header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        mockMvc.perform(put("/api/tachograph/drivers/" + driverAId + "/start-rest").header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        // Company B's tracking lookup returns Company B's shipment, not Company A's
        MvcResult trackB = mockMvc.perform(get("/api/shipments/tracking/TRK-SHARED-001")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(objectMapper.readTree(trackB.getResponse().getContentAsString()).get("id").asLong())
                .isEqualTo(shipmentBId);

        // Company B's dashboard shows ONLY Company B counts
        mockMvc.perform(get("/api/dashboard").header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalShipments").value(1))
                .andExpect(jsonPath("$.totalCustomers").value(1))
                .andExpect(jsonPath("$.totalDrivers").value(1));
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

    private long createDriver(String token, String email, String plate) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/drivers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "firstName", "Driver",
                                "lastName", "Test",
                                "phone", "0501111111",
                                "email", email,
                                "vehiclePlate", plate,
                                "maxCapacity", 1000.0
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }

    private long createStaff(String token, String email, String role) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", "pass123",
                                "role", role
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }

    private long createShipment(String token, long customerId, String tracking) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "trackingNumber", tracking,
                                "origin", "Bakı",
                                "destination", "Gəncə",
                                "weight", 25.0,
                                "customerId", customerId
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode json = objectMapper.readTree(res.getResponse().getContentAsString());
        return json.get("id").asLong();
    }
}
