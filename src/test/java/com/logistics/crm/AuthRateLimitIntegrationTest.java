package com.logistics.crm;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.logistics.crm.security.AuthRateLimitFilter;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.io.File;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/rate-limit-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "app.rate-limit.enabled=true",
        "app.rate-limit.window-seconds=60",
        "app.rate-limit.login-max-requests=3",
        "app.rate-limit.register-max-requests=2",
        "app.rate-limit.refresh-max-requests=2"
})
class AuthRateLimitIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AuthRateLimitFilter authRateLimitFilter;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/rate-limit-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @BeforeEach
    void resetBuckets() {
        authRateLimitFilter.clearBuckets();
    }

    @Test
    void loginEndpointShouldReturn429UnifiedJsonWhenLimitExceededAndIsolateByIp() throws Exception {
        String payload = objectMapper.writeValueAsString(Map.of(
                "email", "missing@company.az",
                "password", "wrongpass"
        ));

        // İlk 3 cəhd limit daxilindədir -> 401 (controller-ə çatır, 429 deyil)
        for (int i = 0; i < 3; i++) {
            mockMvc.perform(post("/api/auth/login")
                            .with(req -> {
                                req.setRemoteAddr("10.10.0.1");
                                return req;
                            })
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(payload))
                    .andExpect(status().isUnauthorized());
        }

        // 4-cü cəhd eyni IP-dən -> 429 Too Many Requests + vahid JSON + Azərbaycan dilində mesaj
        mockMvc.perform(post("/api/auth/login")
                        .with(req -> {
                            req.setRemoteAddr("10.10.0.1");
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"))
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.timestamp").isNotEmpty())
                .andExpect(jsonPath("$.status").value(429))
                .andExpect(jsonPath("$.error").value("Çox Sayda Sorğu"))
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("Çox sayda cəhd edildi")));

        // Fərqli IP-dən gələn sorğu bloklanmamalıdır
        mockMvc.perform(post("/api/auth/login")
                        .with(req -> {
                            req.setRemoteAddr("10.10.0.2");
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isUnauthorized());

        // Digər endpointlər (məs. /actuator/health) təsirlənməməlidir
        mockMvc.perform(get("/actuator/health")
                        .with(req -> {
                            req.setRemoteAddr("10.10.0.1");
                            return req;
                        }))
                .andExpect(status().isOk());
    }

    @Test
    void registerCompanyAndRefreshEndpointsShouldAlsoEnforceRateLimit() throws Exception {
        String invalidRegisterPayload = objectMapper.writeValueAsString(Map.of(
                "companyName", "",
                "taxNumber", "",
                "adminEmail", "bad-email",
                "adminPassword", "123"
        ));

        // register-company: limit = 2
        for (int i = 0; i < 2; i++) {
            mockMvc.perform(post("/api/auth/register-company")
                            .with(req -> {
                                req.setRemoteAddr("10.20.0.1");
                                return req;
                            })
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(invalidRegisterPayload))
                    .andExpect(status().isBadRequest());
        }

        mockMvc.perform(post("/api/auth/register-company")
                        .with(req -> {
                            req.setRemoteAddr("10.20.0.1");
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(invalidRegisterPayload))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.status").value(429))
                .andExpect(jsonPath("$.error").value("Çox Sayda Sorğu"))
                .andExpect(jsonPath("$.message").isNotEmpty());

        // Eyni IP üçün /api/auth/refresh ayrı bucket-dədir: limit = 2
        String refreshPayload = objectMapper.writeValueAsString(Map.of(
                "refreshToken", "invalid-refresh-token"
        ));

        for (int i = 0; i < 2; i++) {
            mockMvc.perform(post("/api/auth/refresh")
                            .with(req -> {
                                req.setRemoteAddr("10.20.0.1");
                                return req;
                            })
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(refreshPayload))
                    .andExpect(status().isUnauthorized());
        }

        mockMvc.perform(post("/api/auth/refresh")
                        .with(req -> {
                            req.setRemoteAddr("10.20.0.1");
                            return req;
                        })
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(refreshPayload))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.status").value(429))
                .andExpect(jsonPath("$.error").value("Çox Sayda Sorğu"))
                .andExpect(jsonPath("$.message").isNotEmpty());
    }

    @Test
    void disabledRateLimiterShouldAllowUnlimitedRequests() throws Exception {
        Clock fixedClock = Clock.fixed(Instant.parse("2026-12-15T12:00:00Z"), ZoneId.of("Asia/Baku"));
        AuthRateLimitFilter disabledFilter = new AuthRateLimitFilter(
                objectMapper, fixedClock, false, 60, 1, 1, 1
        );

        for (int i = 0; i < 5; i++) {
            MockHttpServletRequest req = new MockHttpServletRequest("POST", "/api/auth/login");
            req.setRemoteAddr("10.30.0.1");
            MockHttpServletResponse res = new MockHttpServletResponse();
            MockFilterChain chain = new MockFilterChain();

            disabledFilter.doFilter(req, res, chain);
            assertThat(res.getStatus()).isEqualTo(200);
        }
    }
}
