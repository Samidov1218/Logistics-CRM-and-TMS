package com.logistics.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/pod-photo-deadline-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "app.upload.dir=target/test-uploads-pod"
})
class PodPhotoAndDeadlineIntegrationTests {

    // Minimal valid 1x1 PNG bytes (89 50 4E 47 0D 0A 1A 0A ...)
    private static final byte[] SAMPLE_PNG_BYTES = new byte[]{
            (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
            0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
            0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
            0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, (byte) 0xC4,
            (byte) 0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41,
            0x54, 0x78, (byte) 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
            0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, (byte) 0xB4, 0x00,
            0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, (byte) 0xAE,
            0x42, 0x60, (byte) 0x82
    };

    // Minimal JPEG header bytes (FF D8 FF E0 ...)
    private static final byte[] SAMPLE_JPEG_BYTES = new byte[]{
            (byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0,
            0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01,
            (byte) 0xFF, (byte) 0xD9
    };

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private Clock clock;

    @BeforeAll
    static void cleanArtifacts() throws Exception {
        File db = new File("target/pod-photo-deadline-test.db");
        if (db.exists()) {
            db.delete();
        }
        Path uploadDir = Path.of("target/test-uploads-pod");
        if (Files.exists(uploadDir)) {
            try (var stream = Files.walk(uploadDir)) {
                stream.sorted(Comparator.reverseOrder())
                        .map(Path::toFile)
                        .forEach(File::delete);
            }
        }
    }

    @Test
    void fastCompletedShipmentShouldNotBeLateAndPodPhotoUploadShouldEnforceSecurityAndIsolation() throws Exception {
        String tokenA = registerCompany("POD Express A", "9100000001", "admin@podA.az", "pass123");
        String tokenB = registerCompany("POD Express B", "9200000002", "admin@podB.az", "pass123");

        long customerAId = createCustomer(tokenA, "AzərLogistika MMC", "cust@podA.az");
        mockMvc.perform(post("/api/customers/" + customerAId + "/portal-account")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("password", "cust123"))))
                .andExpect(status().isCreated());
        String customerAToken = login("cust@podA.az", "cust123");

        long driver1Id = createDriverStaff(tokenA, "Kamran", "kamran@podA.az", "driver1pass", "99-PD-101");
        long driver2Id = createDriverStaff(tokenA, "Tural", "tural@podA.az", "driver2pass", "99-PD-102");
        String driver1Token = login("kamran@podA.az", "driver1pass");
        String driver2Token = login("tural@podA.az", "driver2pass");

        // 1. Shipment without scheduledAt/timeWindowEnd completed right after creation -> MUST NOT be late!
        long shipNoDeadlineId = createShipment(tokenA, customerAId, "TRK-FAST-1", null, null);
        // 2. Shipment with future scheduledAt completed right after creation -> MUST NOT be late!
        long shipFutureDeadlineId = createShipment(
                tokenA, customerAId, "TRK-FAST-2",
                LocalDateTime.now(clock).plusHours(3), null
        );

        // Assign driver 1 and start route for both
        for (long sid : new long[]{shipNoDeadlineId, shipFutureDeadlineId}) {
            mockMvc.perform(put("/api/shipments/" + sid + "/assign-driver/" + driver1Id)
                            .header("Authorization", "Bearer " + tokenA))
                    .andExpect(status().isOk());
            mockMvc.perform(put("/api/shipments/" + sid + "/start-route")
                            .header("Authorization", "Bearer " + driver1Token))
                    .andExpect(status().isOk());
        }

        // Validation tests on POST /delivery-photo:
        // a) Invalid MIME type (text/plain) -> 400
        MockMultipartFile textFile = new MockMultipartFile("file", "note.txt", "text/plain", "hello".getBytes());
        mockMvc.perform(multipart("/api/shipments/" + shipNoDeadlineId + "/delivery-photo")
                        .file(textFile)
                        .header("Authorization", "Bearer " + driver1Token))
                .andExpect(status().isBadRequest());

        // b) Spoofed MIME type (image/png header with plain text payload) -> 400
        MockMultipartFile spoofedPng = new MockMultipartFile("file", "fake.png", "image/png", "not-a-png-file".getBytes());
        mockMvc.perform(multipart("/api/shipments/" + shipNoDeadlineId + "/delivery-photo")
                        .file(spoofedPng)
                        .header("Authorization", "Bearer " + driver1Token))
                .andExpect(status().isBadRequest());

        // c) Oversized > 5MB file -> 400
        byte[] oversized = new byte[(5 * 1024 * 1024) + 100];
        System.arraycopy(SAMPLE_PNG_BYTES, 0, oversized, 0, SAMPLE_PNG_BYTES.length);
        MockMultipartFile hugePng = new MockMultipartFile("file", "huge.png", "image/png", oversized);
        mockMvc.perform(multipart("/api/shipments/" + shipNoDeadlineId + "/delivery-photo")
                        .file(hugePng)
                        .header("Authorization", "Bearer " + driver1Token))
                .andExpect(status().is4xxClientError());

        // d) CUSTOMER role cannot upload -> 403
        MockMultipartFile validPng = new MockMultipartFile("file", "pod.png", "image/png", SAMPLE_PNG_BYTES);
        mockMvc.perform(multipart("/api/shipments/" + shipNoDeadlineId + "/delivery-photo")
                        .file(validPng)
                        .header("Authorization", "Bearer " + customerAToken))
                .andExpect(status().isForbidden());

        // e) Unassigned DRIVER cannot upload -> 403
        mockMvc.perform(multipart("/api/shipments/" + shipNoDeadlineId + "/delivery-photo")
                        .file(validPng)
                        .header("Authorization", "Bearer " + driver2Token))
                .andExpect(status().isForbidden());

        // f) Cross-company ADMIN cannot upload -> 404
        mockMvc.perform(multipart("/api/shipments/" + shipNoDeadlineId + "/delivery-photo")
                        .file(validPng)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        // g) Assigned DRIVER uploads valid PNG -> 200 OK & stored under uploads/pod/{companyId}/...
        MvcResult uploadRes = mockMvc.perform(multipart("/api/shipments/" + shipNoDeadlineId + "/delivery-photo")
                        .file(validPng)
                        .header("Authorization", "Bearer " + driver1Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deliveryPhotoUrl").value(org.hamcrest.Matchers.startsWith("uploads/pod/")))
                .andReturn();
        String storedPath = objectMapper.readTree(uploadRes.getResponse().getContentAsString())
                .get("deliveryPhotoUrl").asText();
        assertThat(storedPath).endsWith(".png");

        // Complete delivery WITHOUT passing deliveryPhotoUrl -> uploaded path MUST remain intact & isLate = false!
        mockMvc.perform(put("/api/shipments/" + shipNoDeadlineId + "/complete-delivery")
                        .header("Authorization", "Bearer " + driver1Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "receiverName", "Əli Vəliyev",
                                "deliveryNote", "Qapıda təhvil verildi"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.isLate").value(false))
                .andExpect(jsonPath("$.deliveryPhotoUrl").value(storedPath));

        // Complete second shipment with JPEG uploaded by ADMIN -> blank/missing receiverName MUST be rejected (400), then valid POD succeeds
        MockMultipartFile validJpeg = new MockMultipartFile("file", "pod2.jpg", "image/jpeg", SAMPLE_JPEG_BYTES);
        mockMvc.perform(multipart("/api/shipments/" + shipFutureDeadlineId + "/delivery-photo")
                        .file(validJpeg)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/shipments/" + shipFutureDeadlineId + "/complete-delivery")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/shipments/" + shipFutureDeadlineId + "/complete-delivery")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "   "))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.receiverName").isNotEmpty());
        mockMvc.perform(put("/api/shipments/" + shipFutureDeadlineId + "/complete-delivery")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "Nigar Həsənova"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isLate").value(false))
                .andExpect(jsonPath("$.receiverName").value("Nigar Həsənova"));

        // Dashboard OTDR must be 100.0% (0 late out of 2 delivered)!
        mockMvc.perform(get("/api/dashboard")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.deliveredShipments").value(2))
                .andExpect(jsonPath("$.lateShipments").value(0))
                .andExpect(jsonPath("$.onTimeDeliveryRate").value(100.0));

        // GET /delivery-photo checks:
        // 1) Company A ADMIN gets PNG bytes with image/png Content-Type
        MvcResult getAdminPhoto = mockMvc.perform(get("/api/shipments/" + shipNoDeadlineId + "/delivery-photo")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG))
                .andReturn();
        assertThat(getAdminPhoto.getResponse().getContentAsByteArray()).isEqualTo(SAMPLE_PNG_BYTES);

        // 2) Assigned DRIVER gets PNG
        mockMvc.perform(get("/api/shipments/" + shipNoDeadlineId + "/delivery-photo")
                        .header("Authorization", "Bearer " + driver1Token))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG));

        // 3) Owning CUSTOMER gets PNG
        mockMvc.perform(get("/api/shipments/" + shipNoDeadlineId + "/delivery-photo")
                        .header("Authorization", "Bearer " + customerAToken))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG));

        // 4) Second shipment returns image/jpeg
        mockMvc.perform(get("/api/shipments/" + shipFutureDeadlineId + "/delivery-photo")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG));

        // 5) Unauthenticated request -> 401
        mockMvc.perform(get("/api/shipments/" + shipNoDeadlineId + "/delivery-photo"))
                .andExpect(status().isUnauthorized());

        // 6) Company B ADMIN -> 404 (companyId isolation!)
        mockMvc.perform(get("/api/shipments/" + shipNoDeadlineId + "/delivery-photo")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        // 7) Unassigned DRIVER -> 403
        mockMvc.perform(get("/api/shipments/" + shipNoDeadlineId + "/delivery-photo")
                        .header("Authorization", "Bearer " + driver2Token))
                .andExpect(status().isForbidden());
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
                                "fullName", "Əlaqə Şəxsi",
                                "email", email
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }

    private long createDriverStaff(String token, String firstName, String email, String password, String plate) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("email", email);
        body.put("password", password);
        body.put("role", "DRIVER");
        body.put("firstName", firstName);
        body.put("lastName", "Sürücü");
        body.put("phone", "0501234567");
        body.put("vehiclePlate", plate);
        body.put("maxCapacity", 2000.0);
        body.put("shiftStart", "00:00:00");
        body.put("shiftEnd", "23:59:59");

        mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated());

        String drvToken = login(email, password);
        MvcResult meRes = mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + drvToken))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(meRes.getResponse().getContentAsString()).get("driverId").asLong();
    }

    private long createShipment(
            String token, long customerId, String tracking, LocalDateTime scheduledAt, String timeWindowEnd
    ) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("trackingNumber", tracking);
        body.put("origin", "Bakı, Mərkəz");
        body.put("destination", "Sumqayıt");
        body.put("weight", 25.0);
        body.put("customerId", customerId);
        body.put("isInternational", false);
        if (scheduledAt != null) body.put("scheduledAt", scheduledAt.toString());
        if (timeWindowEnd != null) body.put("timeWindowEnd", timeWindowEnd);

        MvcResult res = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode json = objectMapper.readTree(res.getResponse().getContentAsString());
        return json.get("id").asLong();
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
