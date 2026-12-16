package com.logistics.crm;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.logistics.crm.entity.Customer;
import com.logistics.crm.repository.CustomerRepository;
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
        "spring.datasource.url=jdbc:sqlite:target/p1-auth-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class AuthAndSecurityIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private CustomerRepository customerRepository;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/p1-auth-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void actuatorHealthShouldBePublicAndUp() throws Exception {
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void authValidationRoleAccessAndJpaAuditingShouldWork() throws Exception {
        // Invalid registration -> 400
        mockMvc.perform(post("/api/auth/register-company")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "",
                                "taxNumber", "",
                                "adminEmail", "not-an-email",
                                "adminPassword", "123"
                        ))))
                .andExpect(status().isBadRequest());

        // Valid registration
        MvcResult regRes = mockMvc.perform(post("/api/auth/register-company")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "AuthSec Logistics",
                                "taxNumber", "5556667778",
                                "adminEmail", "admin@authsec.az",
                                "adminPassword", "secret123"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String adminToken = objectMapper.readTree(regRes.getResponse().getContentAsString()).get("token").asText();

        // Duplicate taxNumber -> 400
        mockMvc.perform(post("/api/auth/register-company")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "Other Company",
                                "taxNumber", "5556667778",
                                "adminEmail", "other@authsec.az",
                                "adminPassword", "secret123"
                        ))))
                .andExpect(status().isBadRequest());

        // Login with wrong password -> 401
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "admin@authsec.az",
                                "password", "wrongpass"
                        ))))
                .andExpect(status().isUnauthorized());

        // Login with invalid payload -> 400
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "bad-email",
                                "password", ""
                        ))))
                .andExpect(status().isBadRequest());

        // Admin creates DISPATCHER
        mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "disp@authsec.az",
                                "password", "disp123",
                                "role", "DISPATCHER"
                        ))))
                .andExpect(status().isCreated());

        MvcResult dispLogin = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "disp@authsec.az",
                                "password", "disp123"
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        String dispToken = objectMapper.readTree(dispLogin.getResponse().getContentAsString()).get("token").asText();

        // DISPATCHER cannot access /api/staff (403)
        mockMvc.perform(get("/api/staff").header("Authorization", "Bearer " + dispToken))
                .andExpect(status().isForbidden());

        // DISPATCHER can create customer -> verify JPA Auditing fields populated!
        MvcResult custRes = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + dispToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "Audit Buyer",
                                "fullName", "Kamran Vəliyev",
                                "email", "k@audit.az"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long customerId = objectMapper.readTree(custRes.getResponse().getContentAsString()).get("id").asLong();

        Customer savedCustomer = customerRepository.findById(customerId).orElseThrow();
        assertThat(savedCustomer.getCreatedAt()).isNotNull();
        assertThat(savedCustomer.getUpdatedAt()).isNotNull();
        assertThat(savedCustomer.getCreatedBy()).isEqualTo("disp@authsec.az");

        // DISPATCHER cannot DELETE customer (ADMIN only -> 403)
        mockMvc.perform(delete("/api/customers/" + customerId).header("Authorization", "Bearer " + dispToken))
                .andExpect(status().isForbidden());
    }
}
