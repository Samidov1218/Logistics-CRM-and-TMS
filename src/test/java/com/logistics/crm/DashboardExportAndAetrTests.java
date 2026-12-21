package com.logistics.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.entity.TachographSession;
import com.logistics.crm.enums.TachographSessionType;
import com.logistics.crm.repository.CompanyRepository;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.repository.TachographSessionRepository;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/desktop-block4-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class DashboardExportAndAetrTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DriverRepository driverRepository;

    @Autowired
    private CompanyRepository companyRepository;

    @Autowired
    private TachographSessionRepository tachographSessionRepository;

    @Autowired
    private ShipmentRepository shipmentRepository;

    @Autowired
    private Clock clock;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/desktop-block4-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void multiDayDelayDashboardKpisCsvExportAndAetrTachographShouldWork() throws Exception {
        String tokenA = registerCompany("AETR Logistika A", "7100000001", "admin@aetrA.az", "pass123");
        String tokenB = registerCompany("AETR Logistika B", "7200000002", "admin@aetrB.az", "pass123");

        Company companyA = companyRepository.findByTaxNumber("7100000001").orElseThrow();
        long customerAId = createCustomer(tokenA, "Şərq Ticarət MMC", "info@serq.az");

        // 3 drivers in Company A for AETR tests
        long dViolationId = createDriver(tokenA, "AETR_Viol", "v@aetrA.az", "99-AE-001", 2000.0);
        long dWarningId = createDriver(tokenA, "AETR_Warn", "w@aetrA.az", "99-AE-002", 2000.0);
        long dResetId = createDriver(tokenA, "AETR_Reset", "r@aetrA.az", "99-AE-003", 2000.0);

        LocalDateTime now = LocalDateTime.now(clock);

        // 1. Multi-day delay tracking test:
        // Shipment 1 (domestic): scheduled TOMORROW -> delivered ON TIME (isLate=false)
        long onTimeShipId = createShipment(
                tokenA, customerAId, "TRK-ONTIME-1",
                "Bakı, Nərimanov", "Sumqayıt, Sənaye",
                false, now.plusDays(1), "23:59:00"
        );
        // Past deadline on create MUST be rejected with 400 Bad Request
        Map<String, Object> pastBody = new HashMap<>();
        pastBody.put("trackingNumber", "TRK-PAST-REJECT");
        pastBody.put("origin", "Bakı");
        pastBody.put("destination", "Gəncə");
        pastBody.put("weight", 15.0);
        pastBody.put("customerId", customerAId);
        pastBody.put("isInternational", false);
        pastBody.put("scheduledAt", now.minusHours(2).toString());
        mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(pastBody)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("keçmişdə ola bilməz")));

        // Shipment 2 (international): created with valid future deadline, then simulated 3 DAYS PASSED -> MUST BE LATE (isLate=true)!
        long lateIntlShipId = createShipment(
                tokenA, customerAId, "TRK-LATE-INTL-2",
                "Bakı, Liman", "İstanbul, \"Mərkəz, Anbar\"",
                true, now.plusDays(1), "23:59:00"
        );
        Shipment lateEntity = shipmentRepository.findById(lateIntlShipId).orElseThrow();
        lateEntity.setScheduledAt(now.minusDays(3));
        shipmentRepository.save(lateEntity);
        // Shipment 3 (PENDING with CSV formula injection payload in destination!)
        long formulaShipId = createShipment(
                tokenA, customerAId, "TRK-FORMULA-3",
                "=CMD|' /C calc'!A0", "+SUM(1,2)",
                false, null, null
        );

        // Complete Shipment 1 & 2 via dResetId
        for (long sid : new long[]{onTimeShipId, lateIntlShipId}) {
            mockMvc.perform(put("/api/shipments/" + sid + "/assign-driver/" + dResetId)
                            .header("Authorization", "Bearer " + tokenA))
                    .andExpect(status().isOk());
            mockMvc.perform(put("/api/shipments/" + sid + "/start-route")
                            .header("Authorization", "Bearer " + tokenA))
                    .andExpect(status().isOk());
        }

        // Complete Shipment 1 (on time)
        mockMvc.perform(put("/api/shipments/" + onTimeShipId + "/complete-delivery")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "Təhvil Alan 1"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isLate").value(false))
                .andExpect(jsonPath("$.deliveredAt").isNotEmpty());

        // Complete Shipment 2 (3 days past scheduledAt -> LATE!)
        mockMvc.perform(put("/api/shipments/" + lateIntlShipId + "/complete-delivery")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "Təhvil Alan 2"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.isLate").value(true))
                .andExpect(jsonPath("$.deliveredAt").isNotEmpty());

        // 2. Dashboard KPIs (full + date-filtered + OTDR + domestic/international split + statusCounts)
        LocalDate today = LocalDate.now(clock);
        MvcResult dashRes = mockMvc.perform(get("/api/dashboard")
                        .param("from", today.toString())
                        .param("to", today.toString())
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalShipments").value(3))
                .andExpect(jsonPath("$.deliveredShipments").value(2))
                .andExpect(jsonPath("$.lateShipments").value(1))
                .andExpect(jsonPath("$.onTimeDeliveryRate").value(50.0))
                .andExpect(jsonPath("$.domesticShipments").value(2))
                .andExpect(jsonPath("$.internationalShipments").value(1))
                .andExpect(jsonPath("$.statusCounts.COMPLETED").value(2))
                .andExpect(jsonPath("$.statusCounts.PENDING").value(1))
                .andReturn();

        JsonNode dash = objectMapper.readTree(dashRes.getResponse().getContentAsString());
        BigDecimal domRev = dash.get("domesticRevenue").decimalValue();
        BigDecimal intlRev = dash.get("internationalRevenue").decimalValue();
        BigDecimal totRev = dash.get("totalRevenue").decimalValue();
        assertThat(domRev.add(intlRev)).isEqualByComparingTo(totRev);

        // Date window in past -> 0 shipments, OTDR 0.0
        mockMvc.perform(get("/api/dashboard")
                        .param("from", "2020-01-01")
                        .param("to", "2020-01-02")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalShipments").value(0))
                .andExpect(jsonPath("$.onTimeDeliveryRate").value(0.0));

        // Invalid range (from > to) -> 400
        mockMvc.perform(get("/api/dashboard")
                        .param("from", "2026-12-31")
                        .param("to", "2026-01-01")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isBadRequest());

        // 3. Excel-friendly UTF-8 BOM CSV Export with Formula Injection & RFC 4180 + tenant isolation
        MvcResult csvRes = mockMvc.perform(get("/api/shipments/export")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("yukler_")))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString(".csv")))
                .andReturn();

        byte[] csvBytes = csvRes.getResponse().getContentAsByteArray();
        // Verify UTF-8 BOM (EF BB BF)
        assertThat(csvBytes[0]).isEqualTo((byte) 0xEF);
        assertThat(csvBytes[1]).isEqualTo((byte) 0xBB);
        assertThat(csvBytes[2]).isEqualTo((byte) 0xBF);

        String csvText = new String(csvBytes, 3, csvBytes.length - 3, StandardCharsets.UTF_8);
        assertThat(csvText).contains("İzləmə Nömrəsi");
        assertThat(csvText).contains("Şərq Ticarət MMC");
        // Formula injection neutralized with leading single quote!
        assertThat(csvText).contains("'=CMD|' /C calc'!A0");
        assertThat(csvText).contains("'+SUM(1,2)");
        // RFC 4180 quoting for comma + quotes
        assertThat(csvText).contains("\"İstanbul, \"\"Mərkəz, Anbar\"\"\"");

        // Filter isInternational=true -> only international shipment
        MvcResult intlCsvRes = mockMvc.perform(get("/api/shipments/export")
                        .param("isInternational", "true")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andReturn();
        String intlCsv = new String(intlCsvRes.getResponse().getContentAsByteArray(), StandardCharsets.UTF_8);
        assertThat(intlCsv).contains("TRK-LATE-INTL-2");
        assertThat(intlCsv).doesNotContain("TRK-ONTIME-1");

        // Company B export has ZERO Company A rows
        MvcResult csvBRes = mockMvc.perform(get("/api/shipments/export")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andReturn();
        String csvB = new String(csvBRes.getResponse().getContentAsByteArray(), StandardCharsets.UTF_8);
        assertThat(csvB).doesNotContain("TRK-LATE-INTL-2");

        // 3b. Real Excel (.xlsx) Export via /api/shipments/export/excel & format=xlsx
        MvcResult xlsxRes = mockMvc.perform(get("/api/shipments/export/excel")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("yukler_")))
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString(".xlsx")))
                .andExpect(content().contentType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .andReturn();

        byte[] xlsxBytes = xlsxRes.getResponse().getContentAsByteArray();
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(xlsxBytes))) {
            Sheet sheet = wb.getSheetAt(0);
            assertThat(sheet.getSheetName()).isEqualTo("Yüklər");
            // 1 header row + 3 shipment rows
            assertThat(sheet.getLastRowNum()).isEqualTo(3);

            Row header = sheet.getRow(0);
            assertThat(header.getCell(1).getStringCellValue()).isEqualTo("İzləmə Nömrəsi");
            assertThat(header.getCell(10).getStringCellValue()).isEqualTo("Çəki (kq)");
            assertThat(header.getCell(15).getStringCellValue()).isEqualTo("Yekun Məbləğ");
            XSSFCellStyle headerStyle = (XSSFCellStyle) header.getCell(0).getCellStyle();
            assertThat(headerStyle.getFont().getBold()).isTrue();

            // Verify Azerbaijani characters + real NUMERIC cells (weight, distance, freight, fuel, intlFee, total)
            Row firstDataRow = sheet.getRow(1);
            assertThat(firstDataRow.getCell(6).getStringCellValue()).isEqualTo("Şərq Ticarət MMC");
            assertThat(firstDataRow.getCell(0).getCellType()).isEqualTo(CellType.NUMERIC);
            assertThat(firstDataRow.getCell(10).getCellType()).isEqualTo(CellType.NUMERIC);
            assertThat(firstDataRow.getCell(10).getNumericCellValue()).isEqualTo(50.0);
            assertThat(firstDataRow.getCell(11).getCellType()).isEqualTo(CellType.NUMERIC);
            assertThat(firstDataRow.getCell(12).getCellType()).isEqualTo(CellType.NUMERIC);
            assertThat(firstDataRow.getCell(13).getCellType()).isEqualTo(CellType.NUMERIC);
            assertThat(firstDataRow.getCell(14).getCellType()).isEqualTo(CellType.NUMERIC);
            assertThat(firstDataRow.getCell(15).getCellType()).isEqualTo(CellType.NUMERIC);
        }

        // Excel export with isInternational=true filter + format=xlsx query param
        MvcResult intlXlsxRes = mockMvc.perform(get("/api/shipments/export")
                        .param("format", "xlsx")
                        .param("isInternational", "true")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString(".xlsx")))
                .andReturn();
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(intlXlsxRes.getResponse().getContentAsByteArray()))) {
            Sheet sheet = wb.getSheetAt(0);
            assertThat(sheet.getLastRowNum()).isEqualTo(1);
            assertThat(sheet.getRow(1).getCell(1).getStringCellValue()).isEqualTo("TRK-LATE-INTL-2");
        }

        // Tenant isolation on Excel export: Company B has 0 data rows
        MvcResult xlsxBRes = mockMvc.perform(get("/api/shipments/export/excel")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andReturn();
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(xlsxBRes.getResponse().getContentAsByteArray()))) {
            assertThat(wb.getSheetAt(0).getLastRowNum()).isEqualTo(0);
        }

        // 4. AETR Tachograph Session Tracking + Status API + Smart Dispatch Integration
        Driver dViol = driverRepository.findById(dViolationId).orElseThrow();
        Driver dWarn = driverRepository.findById(dWarningId).orElseThrow();
        Driver dReset = driverRepository.findById(dResetId).orElseThrow();

        // Clean auto-created tiny sessions for deterministic AETR math
        tachographSessionRepository.deleteAll();

        // Driver Violation: 280 min continuous driving (> 270 min limit!)
        tachographSessionRepository.save(TachographSession.builder()
                .driver(dViol).company(companyA)
                .sessionType(TachographSessionType.DRIVING)
                .startedAt(now.minusMinutes(280)).endedAt(now).build());

        // Driver Warning: 250 min continuous driving (between 240 and 270)
        tachographSessionRepository.save(TachographSession.builder()
                .driver(dWarn).company(companyA)
                .sessionType(TachographSessionType.DRIVING)
                .startedAt(now.minusMinutes(250)).endedAt(now).build());

        // Driver Reset: 250 min driving + 50 min REST (>= 45 min resets continuous!) + 30 min driving
        tachographSessionRepository.save(TachographSession.builder()
                .driver(dReset).company(companyA)
                .sessionType(TachographSessionType.DRIVING)
                .startedAt(now.minusMinutes(330)).endedAt(now.minusMinutes(80)).build());
        tachographSessionRepository.save(TachographSession.builder()
                .driver(dReset).company(companyA)
                .sessionType(TachographSessionType.REST)
                .startedAt(now.minusMinutes(80)).endedAt(now.minusMinutes(30)).build());
        tachographSessionRepository.save(TachographSession.builder()
                .driver(dReset).company(companyA)
                .sessionType(TachographSessionType.DRIVING)
                .startedAt(now.minusMinutes(30)).endedAt(now).build());

        // Check /api/tachograph/drivers/{id}/status
        mockMvc.perform(get("/api/tachograph/drivers/" + dViolationId + "/status")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.warningLevel").value("VIOLATION"))
                .andExpect(jsonPath("$.continuousDrivingMinutes").value(280))
                .andExpect(jsonPath("$.remainingContinuousMinutes").value(0));

        mockMvc.perform(get("/api/tachograph/drivers/" + dWarningId + "/status")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.warningLevel").value("WARNING"))
                .andExpect(jsonPath("$.continuousDrivingMinutes").value(250))
                .andExpect(jsonPath("$.remainingContinuousMinutes").value(20));

        mockMvc.perform(get("/api/tachograph/drivers/" + dResetId + "/status")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.warningLevel").value("OK"))
                .andExpect(jsonPath("$.continuousDrivingMinutes").value(30))
                .andExpect(jsonPath("$.remainingContinuousMinutes").value(240));

        // Tenant isolation on tachograph status
        mockMvc.perform(get("/api/tachograph/drivers/" + dViolationId + "/status")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        // Smart Dispatch MUST mark AETR VIOLATION driver as ineligible with reason!
        MvcResult suggestRes = mockMvc.perform(get("/api/shipments/" + formulaShipId + "/suggested-drivers")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode suggestions = objectMapper.readTree(suggestRes.getResponse().getContentAsString());
        assertThat(suggestions.size()).isEqualTo(3);

        // #1: dReset (OK), #2: dWarn (WARNING, penalized score), #3: dViol (VIOLATION -> eligible=false!)
        assertThat(suggestions.get(0).get("driverId").asLong()).isEqualTo(dResetId);
        assertThat(suggestions.get(0).get("eligible").asBoolean()).isTrue();
        assertThat(suggestions.get(0).get("aetrWarningLevel").asText()).isEqualTo("OK");

        assertThat(suggestions.get(1).get("driverId").asLong()).isEqualTo(dWarningId);
        assertThat(suggestions.get(1).get("eligible").asBoolean()).isTrue();
        assertThat(suggestions.get(1).get("aetrWarningLevel").asText()).isEqualTo("WARNING");

        assertThat(suggestions.get(2).get("driverId").asLong()).isEqualTo(dViolationId);
        assertThat(suggestions.get(2).get("eligible").asBoolean()).isFalse();
        assertThat(suggestions.get(2).get("aetrWarningLevel").asText()).isEqualTo("VIOLATION");
        assertThat(suggestions.get(2).get("ineligibilityReasons").get(0).asText()).contains("AETR");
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

    private long createDriver(String token, String firstName, String email, String plate, double maxCap) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/drivers")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "firstName", firstName,
                                "lastName", "Sürücü",
                                "phone", "0501234567",
                                "email", email,
                                "vehiclePlate", plate,
                                "maxCapacity", maxCap,
                                "shiftStart", "00:00:00",
                                "shiftEnd", "23:59:59"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }

    private long createShipment(
            String token, long customerId, String tracking, String origin, String destination,
            boolean isIntl, LocalDateTime scheduledAt, String timeWindowEnd
    ) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("trackingNumber", tracking);
        body.put("origin", origin);
        body.put("destination", destination);
        body.put("weight", 50.0);
        body.put("customerId", customerId);
        body.put("isInternational", isIntl);
        if (scheduledAt != null) body.put("scheduledAt", scheduledAt.toString());
        if (timeWindowEnd != null) body.put("timeWindowEnd", timeWindowEnd);

        MvcResult res = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("id").asLong();
    }
}
