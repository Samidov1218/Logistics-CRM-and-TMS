package com.logistics.crm;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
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
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/company-branding-invoice-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "app.upload.dir=target/test-uploads-logos"
})
class CompanyBrandingAndInvoicePdfIntegrationTests {

    // Minimal valid 1x1 PNG (89 50 4E 47 0D 0A 1A 0A ...)
    private static final byte[] VALID_PNG_BYTES = new byte[]{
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

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @BeforeAll
    static void cleanArtifacts() throws Exception {
        File db = new File("target/company-branding-invoice-test.db");
        if (db.exists()) {
            db.delete();
        }
        Path uploadDir = Path.of("target/test-uploads-logos");
        if (Files.exists(uploadDir)) {
            try (var stream = Files.walk(uploadDir)) {
                stream.sorted(Comparator.reverseOrder())
                        .map(Path::toFile)
                        .forEach(File::delete);
            }
        }
    }

    @Test
    void companyBrandingLogoLifecycleIsolationAndCorporateInvoicePdfShouldWork() throws Exception {
        String adminAToken = registerCompany("NoNami Logistics", "6100000001", "admin@nonami.az", "pass123");
        String adminBToken = registerCompany("Kaspian Freight", "6200000002", "admin@kaspian.az", "pass123");

        // Dispatcher & Driver in Company A
        createStaff(adminAToken, "disp@nonami.az", "disp123", "DISPATCHER");
        createStaff(adminAToken, "drv@nonami.az", "drv123", "DRIVER");
        String dispAToken = login("disp@nonami.az", "disp123");
        String drvAToken = login("drv@nonami.az", "drv123");

        // 1. Update Company A settings with invoice branding fields
        Map<String, Object> settingsPayload = new HashMap<>();
        settingsPayload.put("warehouseName", "Bakı Nərimanov Anbarı");
        settingsPayload.put("warehouseLatitude", 40.4150);
        settingsPayload.put("warehouseLongitude", 49.8650);
        settingsPayload.put("domesticTariffPerKm", 1.20);
        settingsPayload.put("internationalTariffPerKm", 2.20);
        settingsPayload.put("internationalFixedFee", 75.00);
        settingsPayload.put("fuelSurchargeRate", 0.10);
        settingsPayload.put("minimumCharge", 10.00);
        settingsPayload.put("roadFactor", 1.30);
        settingsPayload.put("currency", "AZN");
        settingsPayload.put("timezone", "Asia/Baku");
        settingsPayload.put("companyPhone", "+994124005566");
        settingsPayload.put("companyEmail", "billing@nonami.az");
        settingsPayload.put("companyWebsite", "https://nonami.az");
        settingsPayload.put("taxId", "1400998877");
        settingsPayload.put("invoiceNotes", "Ödəniş 14 iş günü ərzində bank köçürməsi ilə həyata keçirilir.");

        mockMvc.perform(put("/api/company/settings")
                        .header("Authorization", "Bearer " + adminAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(settingsPayload)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.companyPhone").value("+994124005566"))
                .andExpect(jsonPath("$.companyEmail").value("billing@nonami.az"))
                .andExpect(jsonPath("$.companyWebsite").value("https://nonami.az"))
                .andExpect(jsonPath("$.taxId").value("1400998877"))
                .andExpect(jsonPath("$.invoiceNotes").value("Ödəniş 14 iş günü ərzində bank köçürməsi ilə həyata keçirilir."));

        // Create Customer + Domestic & International Shipments for Company A
        long customerId = createCustomer(adminAToken, "Şərq İdxal MMC", "Tural Məmmədov", "tural@serq.az");
        long domesticShipId = createShipment(adminAToken, customerId, "TRK-INV-DOM-1", false, null);
        long intlShipId = createShipment(adminAToken, customerId, "TRK-INV-INTL-2", true, "CMR-2026-9901");

        // 2. Generate PDF BEFORE uploading logo -> Automatic Vector Emblem mode!
        byte[] domesticPdf = downloadInvoice(adminAToken, domesticShipId);
        assertThat(new String(domesticPdf, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
        String domesticText = extractPdfText(domesticPdf);
        assertThat(domesticText).contains("YÜK FAKTURASI");
        assertThat(domesticText).contains("NoNami Logistics");
        assertThat(domesticText).contains("NL");
        assertThat(domesticText).contains("NONAMI");
        assertThat(domesticText).contains("TRK-INV-DOM-1");
        assertThat(domesticText).contains("1400998877");
        assertThat(domesticText).contains("billing@nonami.az");
        assertThat(domesticText).contains("Şərq İdxal MMC");
        assertThat(domesticText).contains("Daşıma Xidmətləri");
        assertThat(domesticText).contains("Faktura Yekunu");
        assertThat(domesticText).contains("Ödəniş 14 iş günü");

        byte[] intlPdf = downloadInvoice(adminAToken, intlShipId);
        String intlText = extractPdfText(intlPdf);
        assertThat(intlText).contains("BEYNƏLXALQ YÜK FAKTURASI");
        assertThat(intlText).contains("CMR-2026-9901");
        assertThat(intlText).contains("75.00 AZN");

        // 3. Logo endpoint validations & RBAC
        MockMultipartFile validPng = new MockMultipartFile("file", "logo.png", "image/png", VALID_PNG_BYTES);
        MockMultipartFile badType = new MockMultipartFile("file", "doc.txt", "text/plain", "hello".getBytes());
        MockMultipartFile spoofedPng = new MockMultipartFile("file", "fake.png", "image/png", "not-png".getBytes());

        byte[] tooLarge = new byte[(2 * 1024 * 1024) + 128];
        System.arraycopy(VALID_PNG_BYTES, 0, tooLarge, 0, VALID_PNG_BYTES.length);
        MockMultipartFile oversizedLogo = new MockMultipartFile("file", "big.png", "image/png", tooLarge);

        // No logo yet -> GET returns 404
        mockMvc.perform(get("/api/company/settings/logo")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isNotFound());

        // DISPATCHER and DRIVER cannot upload or delete logo -> 403
        mockMvc.perform(multipart("/api/company/settings/logo")
                        .file(validPng)
                        .header("Authorization", "Bearer " + dispAToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(multipart("/api/company/settings/logo")
                        .file(validPng)
                        .header("Authorization", "Bearer " + drvAToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/company/settings/logo")
                        .header("Authorization", "Bearer " + dispAToken))
                .andExpect(status().isForbidden());

        // Invalid MIME, spoofed magic bytes, and > 2MB -> 400
        mockMvc.perform(multipart("/api/company/settings/logo")
                        .file(badType)
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isBadRequest());
        mockMvc.perform(multipart("/api/company/settings/logo")
                        .file(spoofedPng)
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isBadRequest());
        mockMvc.perform(multipart("/api/company/settings/logo")
                        .file(oversizedLogo)
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isBadRequest());

        // 4. ADMIN uploads valid PNG logo -> stored under uploads/logos/{companyId}/...
        MvcResult uploadRes = mockMvc.perform(multipart("/api/company/settings/logo")
                        .file(validPng)
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.logoPath").value(org.hamcrest.Matchers.startsWith("uploads/logos/")))
                .andReturn();
        String savedLogoPath = objectMapper.readTree(uploadRes.getResponse().getContentAsString())
                .get("logoPath").asText();

        // Updating text settings preserves existing logoPath!
        mockMvc.perform(put("/api/company/settings")
                        .header("Authorization", "Bearer " + adminAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(settingsPayload)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.logoPath").value(savedLogoPath));

        // ADMIN, DISPATCHER, DRIVER of Company A can GET the logo
        for (String tok : new String[]{adminAToken, dispAToken, drvAToken}) {
            MvcResult logoRes = mockMvc.perform(get("/api/company/settings/logo")
                            .header("Authorization", "Bearer " + tok))
                    .andExpect(status().isOk())
                    .andExpect(content().contentType(MediaType.IMAGE_PNG))
                    .andReturn();
            assertThat(logoRes.getResponse().getContentAsByteArray()).isEqualTo(VALID_PNG_BYTES);
        }

        // SaaS Isolation: Company B does NOT see Company A's logo -> 404!
        mockMvc.perform(get("/api/company/settings/logo")
                        .header("Authorization", "Bearer " + adminBToken))
                .andExpect(status().isNotFound());

        // 5. Generate PDF WITH uploaded real logo -> valid PDF & no vector emblem initials text needed
        byte[] pdfWithRealLogo = downloadInvoice(adminAToken, domesticShipId);
        assertThat(new String(pdfWithRealLogo, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
        try (PdfReader reader = new PdfReader(pdfWithRealLogo)) {
            assertThat(reader.getNumberOfPages()).isEqualTo(1);
            String textWithLogo = new PdfTextExtractor(reader).getTextFromPage(1);
            assertThat(textWithLogo).contains("YÜK FAKTURASI");
            assertThat(textWithLogo).contains("TRK-INV-DOM-1");
        }

        // 6. ADMIN deletes logo -> 204, logoPath null, GET returns 404, PDF falls back cleanly to vector emblem
        mockMvc.perform(delete("/api/company/settings/logo")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/company/settings")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.logoPath").doesNotExist());

        mockMvc.perform(get("/api/company/settings/logo")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isNotFound());

        byte[] pdfAfterDelete = downloadInvoice(adminAToken, domesticShipId);
        assertThat(extractPdfText(pdfAfterDelete)).contains("NONAMI");
    }

    private byte[] downloadInvoice(String token, long shipmentId) throws Exception {
        MvcResult res = mockMvc.perform(get("/api/shipments/" + shipmentId + "/invoice")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andReturn();
        return res.getResponse().getContentAsByteArray();
    }

    private String extractPdfText(byte[] pdfBytes) throws Exception {
        try (PdfReader reader = new PdfReader(pdfBytes)) {
            assertThat(reader.getNumberOfPages()).isGreaterThanOrEqualTo(1);
            StringBuilder sb = new StringBuilder();
            PdfTextExtractor extractor = new PdfTextExtractor(reader);
            for (int i = 1; i <= reader.getNumberOfPages(); i++) {
                sb.append(extractor.getTextFromPage(i)).append(" ");
            }
            return sb.toString().replaceAll("\\s+", " ").trim();
        }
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

    private void createStaff(String adminToken, String email, String password, String role) throws Exception {
        mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "password", password,
                                "role", role
                        ))))
                .andExpect(status().isCreated());
    }

    private long createCustomer(String token, String companyName, String fullName, String email) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", companyName,
                                "fullName", fullName,
                                "phone", "+994501112233",
                                "email", email
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }

    private long createShipment(
            String token, long customerId, String tracking, boolean isInternational, String cmr
    ) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("trackingNumber", tracking);
        body.put("origin", "Bakı, Nərimanov");
        body.put("destination", isInternational ? "İstanbul, Türkiyə" : "Gəncə, Mərkəz");
        body.put("weight", 120.0);
        body.put("customerId", customerId);
        body.put("latitude", isInternational ? 41.0082 : 40.6828);
        body.put("longitude", isInternational ? 28.9784 : 46.3606);
        body.put("isInternational", isInternational);
        body.put("priority", "HIGH");
        body.put("type", "DELIVERY");
        if (cmr != null) {
            body.put("customsDeclarationNumber", cmr);
        }

        MvcResult res = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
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
