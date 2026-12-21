package com.logistics.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.logistics.crm.entity.SalesQuote;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.enums.QuoteRottingStatus;
import com.logistics.crm.repository.SalesQuoteRepository;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.service.SalesQuoteService;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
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
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/sales-pipeline-profitability-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop"
})
class SalesPipelineAndProfitabilityTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private SalesQuoteRepository salesQuoteRepository;

    @Autowired
    private ShipmentRepository shipmentRepository;

    @Autowired
    private SalesQuoteService salesQuoteService;

    @Autowired
    private Clock clock;

    @BeforeAll
    static void cleanDb() {
        File db = new File("target/sales-pipeline-profitability-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    @Test
    void pipelineCrmRottingConversionProfitabilityDemurrageAndIsolationShouldWork() throws Exception {
        String adminAToken = registerCompany("Apex Pipeline A", "5100000001", "admin@apexA.az", "pass123");
        String adminBToken = registerCompany("Apex Pipeline B", "5200000002", "admin@apexB.az", "pass123");

        createStaff(adminAToken, "disp@apexA.az", "disp123", "DISPATCHER");
        String dispAToken = login("disp@apexA.az", "disp123");
        long driverAId = createDriver(adminAToken, "Samir", "samir@apexA.az", "99-AP-101");

        LocalDateTime now = LocalDateTime.now(clock);

        // ============================================================
        // 1. PIPELINE CRM: Quote CRUD, Stage Transitions, Rotting SLA, Weighted Forecast
        // ============================================================
        // Quote 1: Prospect (no existing customer), 1000 EUR, NEW_INQUIRY (15%) -> weighted = 150.00
        MvcResult q1Res = mockMvc.perform(post("/api/quotes")
                        .header("Authorization", "Bearer " + dispAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.ofEntries(
                                Map.entry("prospectCompanyName", "Xəzər İnşaat MMC"),
                                Map.entry("prospectContactName", "Elçin Məmmədov"),
                                Map.entry("prospectPhone", "+994501112233"),
                                Map.entry("prospectEmail", "elcin@xezerinsaat.az"),
                                Map.entry("origin", "Bakı, Liman"),
                                Map.entry("destination", "Gəncə, Sənaye"),
                                Map.entry("latitude", 40.6828),
                                Map.entry("longitude", 46.3606),
                                Map.entry("weight", 800.0),
                                Map.entry("isInternational", false),
                                Map.entry("priority", "HIGH"),
                                Map.entry("estimatedRevenue", 1000.00),
                                Map.entry("estimatedCost", 650.00)
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.quoteNumber").value(org.hamcrest.Matchers.startsWith("QT-")))
                .andExpect(jsonPath("$.stage").value("NEW_INQUIRY"))
                .andExpect(jsonPath("$.winProbability").value(15))
                .andExpect(jsonPath("$.rottingStatus").value("FRESH"))
                .andReturn();
        long quote1Id = objectMapper.readTree(q1Res.getResponse().getContentAsString()).get("id").asLong();

        // Quote 2: 2000 EUR -> move to QUOTED (40%) -> weighted = 800.00
        MvcResult q2Res = mockMvc.perform(post("/api/quotes")
                        .header("Authorization", "Bearer " + adminAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "prospectCompanyName", "Qafqaz Ticarət",
                                "origin", "Bakı",
                                "destination", "Tbilisi",
                                "weight", 1500.0,
                                "isInternational", true,
                                "estimatedRevenue", 2000.00,
                                "estimatedCost", 1300.00
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long quote2Id = objectMapper.readTree(q2Res.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(patch("/api/quotes/" + quote2Id + "/stage")
                        .header("Authorization", "Bearer " + dispAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("stage", "QUOTED"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stage").value("QUOTED"))
                .andExpect(jsonPath("$.winProbability").value(40));

        // Quote 3: 500 EUR -> move to LOST (0%) with lostReason -> weighted = 0.00, rotting = FRESH
        MvcResult q3Res = mockMvc.perform(post("/api/quotes")
                        .header("Authorization", "Bearer " + adminAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "prospectCompanyName", "Köhnə Müştəri",
                                "origin", "Bakı",
                                "destination", "Sumqayıt",
                                "weight", 100.0,
                                "estimatedRevenue", 500.00
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long quote3Id = objectMapper.readTree(q3Res.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(patch("/api/quotes/" + quote3Id + "/stage")
                        .header("Authorization", "Bearer " + adminAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "stage", "LOST",
                                "lostReason", "Rəqib daha aşağı qiymət təklif etdi"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stage").value("LOST"))
                .andExpect(jsonPath("$.winProbability").value(0))
                .andExpect(jsonPath("$.lostReason").value("Rəqib daha aşağı qiymət təklif etdi"));

        // Rotting SLA verification with Clock:
        // Quote 1 -> 25 hours old => WARNING; Quote 2 -> 50 hours old => ROTTING; Quote 3 (LOST, 70 hours) => FRESH
        SalesQuote q1Entity = salesQuoteRepository.findById(quote1Id).orElseThrow();
        q1Entity.setStageUpdatedAt(now.minusHours(25));
        salesQuoteRepository.save(q1Entity);

        SalesQuote q2Entity = salesQuoteRepository.findById(quote2Id).orElseThrow();
        q2Entity.setStageUpdatedAt(now.minusHours(50));
        salesQuoteRepository.save(q2Entity);

        SalesQuote q3Entity = salesQuoteRepository.findById(quote3Id).orElseThrow();
        q3Entity.setStageUpdatedAt(now.minusHours(70));
        salesQuoteRepository.save(q3Entity);

        assertThat(salesQuoteService.evaluateRottingStatus(q1Entity, now)).isEqualTo(QuoteRottingStatus.WARNING);
        assertThat(salesQuoteService.evaluateRottingStatus(q2Entity, now)).isEqualTo(QuoteRottingStatus.ROTTING);
        assertThat(salesQuoteService.evaluateRottingStatus(q3Entity, now)).isEqualTo(QuoteRottingStatus.FRESH);

        // Verify GET /api/quotes/{id} & GET /api/quotes/pipeline-summary
        mockMvc.perform(get("/api/quotes/" + quote1Id).header("Authorization", "Bearer " + dispAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rottingStatus").value("WARNING"))
                .andExpect(jsonPath("$.hoursInCurrentStage").value(org.hamcrest.Matchers.greaterThanOrEqualTo(25)));

        mockMvc.perform(get("/api/quotes/" + quote2Id).header("Authorization", "Bearer " + dispAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rottingStatus").value("ROTTING"))
                .andExpect(jsonPath("$.hoursInCurrentStage").value(org.hamcrest.Matchers.greaterThanOrEqualTo(50)));

        // Weighted forecast = 1000*15% (150) + 2000*40% (800) + 500*0% (0) = 950.00!
        mockMvc.perform(get("/api/quotes/pipeline-summary").header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalQuotes").value(3))
                .andExpect(jsonPath("$.activeQuotes").value(2))
                .andExpect(jsonPath("$.lostQuotes").value(1))
                .andExpect(jsonPath("$.warningCount").value(1))
                .andExpect(jsonPath("$.rottingCount").value(1))
                .andExpect(jsonPath("$.weightedForecast").value(950.0));

        // DISPATCHER cannot DELETE quote (403); ADMIN can delete quote3 (204)
        mockMvc.perform(delete("/api/quotes/" + quote3Id).header("Authorization", "Bearer " + dispAToken))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/quotes/" + quote3Id).header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isNoContent());

        // SaaS Isolation on Quotes: Company B sees 0 quotes & gets 404 on Company A quote
        mockMvc.perform(get("/api/quotes").header("Authorization", "Bearer " + adminBToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(get("/api/quotes/" + quote1Id).header("Authorization", "Bearer " + adminBToken))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/quotes/" + quote1Id + "/convert-to-shipment")
                        .header("Authorization", "Bearer " + adminBToken))
                .andExpect(status().isNotFound());

        // ============================================================
        // 2. 1-CLICK CONVERT TO SHIPMENT + 409 CONFLICT ON DUPLICATE
        // ============================================================
        MvcResult convertRes = mockMvc.perform(post("/api/quotes/" + quote1Id + "/convert-to-shipment")
                        .header("Authorization", "Bearer " + dispAToken))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").isNumber())
                .andExpect(jsonPath("$.customerCompanyName").value("Xəzər İnşaat MMC"))
                .andExpect(jsonPath("$.origin").value("Bakı, Liman"))
                .andExpect(jsonPath("$.destination").value("Gəncə, Sənaye"))
                .andReturn();
        JsonNode convertedShipment = objectMapper.readTree(convertRes.getResponse().getContentAsString());
        long ship1Id = convertedShipment.get("id").asLong();
        BigDecimal ship1BaseRevenue = convertedShipment.get("totalCost").decimalValue();

        // Quote 1 is now WON (100%) and linked to ship1Id
        mockMvc.perform(get("/api/quotes/" + quote1Id).header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.stage").value("WON"))
                .andExpect(jsonPath("$.winProbability").value(100))
                .andExpect(jsonPath("$.convertedShipmentId").value(ship1Id));

        // Duplicate conversion MUST return 409 Conflict!
        mockMvc.perform(post("/api/quotes/" + quote1Id + "/convert-to-shipment")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isConflict());

        // ============================================================
        // 3. DEMURRAGE / WAITING TIMER (120 min free = 0; 180 min = 1h * 25.00 = 25.00)
        // ============================================================
        // Assign driver & start route on ship1
        mockMvc.perform(put("/api/shipments/" + ship1Id + "/assign-driver/" + driverAId)
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/shipments/" + ship1Id + "/start-route")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk());

        // Case A: Waiting 90 min (within 120 min free limit) -> detentionFee = 0.00
        mockMvc.perform(post("/api/shipments/" + ship1Id + "/waiting/start")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.freeWaitingMinutes").value(120))
                .andExpect(jsonPath("$.detentionRatePerHour").value(25.0));

        Shipment s1 = shipmentRepository.findById(ship1Id).orElseThrow();
        s1.setWaitingStartedAt(LocalDateTime.now(clock).minusMinutes(90));
        shipmentRepository.save(s1);

        mockMvc.perform(post("/api/shipments/" + ship1Id + "/waiting/stop")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.detentionFee").value(0.0));

        // Case B: Waiting 180 min (60 min over 120 min limit @ 25.00/hr) -> detentionFee = 25.00!
        mockMvc.perform(post("/api/shipments/" + ship1Id + "/waiting/start")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk());

        s1 = shipmentRepository.findById(ship1Id).orElseThrow();
        s1.setWaitingStartedAt(LocalDateTime.now(clock).minusMinutes(180));
        shipmentRepository.save(s1);

        MvcResult stopRes = mockMvc.perform(post("/api/shipments/" + ship1Id + "/waiting/stop")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.detentionFee").value(25.0))
                .andReturn();
        BigDecimal ship1TotalWithDemurrage = objectMapper.readTree(stopRes.getResponse().getContentAsString())
                .get("totalCost").decimalValue();
        assertThat(ship1TotalWithDemurrage).isEqualByComparingTo(ship1BaseRevenue.add(new BigDecimal("25.00")));

        // ============================================================
        // 4. PROFITABILITY / MARGIN (profitable shipment + loss-making shipment)
        // ============================================================
        // Ship 1: set internal costs to 150 + 30 + 20 = 200.00 (profitable)
        MvcResult fin1Res = mockMvc.perform(put("/api/shipments/" + ship1Id + "/financials")
                        .header("Authorization", "Bearer " + dispAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "carrierCost", 150.00,
                                "actualFuelCost", 30.00,
                                "tollAndOtherCost", 20.00
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalInternalCost").value(200.0))
                .andExpect(jsonPath("$.lossMaking").value(false))
                .andReturn();
        JsonNode fin1 = objectMapper.readTree(fin1Res.getResponse().getContentAsString());
        BigDecimal expectedNetProfit1 = ship1TotalWithDemurrage.subtract(new BigDecimal("200.00"));
        assertThat(fin1.get("netProfit").decimalValue()).isEqualByComparingTo(expectedNetProfit1);

        // Complete Ship 1
        mockMvc.perform(put("/api/shipments/" + ship1Id + "/complete-delivery")
                        .header("Authorization", "Bearer " + adminAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "Orxan Əliyev"))))
                .andExpect(status().isOk());

        // Ship 2 (from Quote 2 -> convert & make LOSS-MAKING with huge internal cost)
        MvcResult convert2Res = mockMvc.perform(post("/api/quotes/" + quote2Id + "/convert-to-shipment")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isCreated())
                .andReturn();
        long ship2Id = objectMapper.readTree(convert2Res.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(put("/api/shipments/" + ship2Id + "/financials")
                        .header("Authorization", "Bearer " + adminAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "carrierCost", 5000.00,
                                "actualFuelCost", 500.00,
                                "tollAndOtherCost", 200.00
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalInternalCost").value(5700.0))
                .andExpect(jsonPath("$.lossMaking").value(true));

        // Complete Ship 2 so Dashboard includes both
        mockMvc.perform(put("/api/shipments/" + ship2Id + "/assign-driver/" + driverAId)
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/shipments/" + ship2Id + "/start-route")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/shipments/" + ship2Id + "/complete-delivery")
                        .header("Authorization", "Bearer " + adminAToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "Kamran Vəliyev"))))
                .andExpect(status().isOk());

        // Dashboard includes detentionFee, totalInternalCost, totalNetProfit, averageMarginPercent, lossMakingShipments
        mockMvc.perform(get("/api/dashboard").header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalDetentionFee").value(25.0))
                .andExpect(jsonPath("$.totalInternalCost").value(5900.0))
                .andExpect(jsonPath("$.lossMakingShipments").value(1));

        // SaaS Isolation on Financials & Waiting endpoints: Company B gets 404
        mockMvc.perform(put("/api/shipments/" + ship1Id + "/financials")
                        .header("Authorization", "Bearer " + adminBToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("carrierCost", 10.00))))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/shipments/" + ship1Id + "/waiting/start")
                        .header("Authorization", "Bearer " + adminBToken))
                .andExpect(status().isNotFound());

        // ============================================================
        // 5. PDF INVOICE & EXCEL EXPORT WITH DEMURRAGE / PROFITABILITY
        // ============================================================
        MvcResult pdfRes = mockMvc.perform(get("/api/shipments/" + ship1Id + "/invoice")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF))
                .andReturn();
        try (PdfReader reader = new PdfReader(pdfRes.getResponse().getContentAsByteArray())) {
            String pdfText = new PdfTextExtractor(reader).getTextFromPage(1).replaceAll("\\s+", " ");
            assertThat(pdfText).contains("Boşdayanma (Demurrage) haqqı");
            assertThat(pdfText).contains("25.00");
        }

        MvcResult xlsxRes = mockMvc.perform(get("/api/shipments/export/excel")
                        .header("Authorization", "Bearer " + adminAToken))
                .andExpect(status().isOk())
                .andReturn();
        try (XSSFWorkbook wb = new XSSFWorkbook(new ByteArrayInputStream(xlsxRes.getResponse().getContentAsByteArray()))) {
            Sheet sheet = wb.getSheetAt(0);
            Row header = sheet.getRow(0);
            assertThat(header.getCell(22).getStringCellValue()).isEqualTo("Boşdayanma");
            assertThat(header.getCell(23).getStringCellValue()).isEqualTo("Daxili Xərc");
            assertThat(header.getCell(24).getStringCellValue()).isEqualTo("Xalis Mənfəət");

            Row row = sheet.getRow(2); // ship1 (ordered DESC by id -> row 1 is ship2, row 2 is ship1)
            assertThat(row.getCell(22).getCellType()).isEqualTo(CellType.NUMERIC);
            assertThat(row.getCell(22).getNumericCellValue()).isEqualTo(25.0);
            assertThat(row.getCell(23).getCellType()).isEqualTo(CellType.NUMERIC);
            assertThat(row.getCell(23).getNumericCellValue()).isEqualTo(200.0);
            assertThat(row.getCell(24).getCellType()).isEqualTo(CellType.NUMERIC);
        }
    }

    @Test
    void demurrageTimerShouldLockOnCompletedShipmentAndAutoCloseOnDelivery() throws Exception {
        String adminToken = registerCompany("Demurrage Guard Co", "5300000003", "admin@demguard.az", "pass123");
        long driverId = createDriver(adminToken, "Rəşad", "reshad@demguard.az", "99-DG-202");

        // Create customer
        MvcResult custRes = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "companyName", "Bakı Terminal MMC",
                                "fullName", "Orxan Məmmədov",
                                "email", "orxan@terminal.az",
                                "phone", "0501112233",
                                "address", "Bakı, Qaradağ"
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long customerId = objectMapper.readTree(custRes.getResponse().getContentAsString()).get("id").asLong();

        // Create shipment, assign driver, and start route
        MvcResult shipRes = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "customerId", customerId,
                                "origin", "Bakı, Anbar",
                                "destination", "Sumqayıt, Sənaye",
                                "weight", 500.0,
                                "latitude", 40.5897,
                                "longitude", 49.6686
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode createdShip = objectMapper.readTree(shipRes.getResponse().getContentAsString());
        long shipId = createdShip.get("id").asLong();
        BigDecimal baseRevenue = createdShip.get("totalCost").decimalValue();

        mockMvc.perform(put("/api/shipments/" + shipId + "/assign-driver/" + driverId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());
        mockMvc.perform(put("/api/shipments/" + shipId + "/start-route")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());

        // Start waiting timer and backdate waitingStartedAt by 180 minutes (120 min free + 60 min extra @ 25/hr = 25.00)
        mockMvc.perform(post("/api/shipments/" + shipId + "/waiting/start")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.waitingStartedAt").isNotEmpty())
                .andExpect(jsonPath("$.waitingEndedAt").isEmpty());

        Shipment shipEntity = shipmentRepository.findById(shipId).orElseThrow();
        shipEntity.setWaitingStartedAt(LocalDateTime.now(clock).minusMinutes(180));
        shipmentRepository.save(shipEntity);

        // (b) Complete delivery while waiting timer is still open -> auto-closes timer & calculates detentionFee
        MvcResult completedRes = mockMvc.perform(put("/api/shipments/" + shipId + "/complete-delivery")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "Elçin"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"))
                .andExpect(jsonPath("$.waitingEndedAt").isNotEmpty())
                .andExpect(jsonPath("$.detentionFee").value(25.0))
                .andReturn();
        JsonNode completedNode = objectMapper.readTree(completedRes.getResponse().getContentAsString());
        assertThat(completedNode.get("totalCost").decimalValue())
                .isEqualByComparingTo(baseRevenue.add(new BigDecimal("25.00")));
        assertThat(completedNode.get("waitingMinutes").asLong()).isGreaterThanOrEqualTo(180L);

        // (a) Terminal status (COMPLETED) blocks both /waiting/start and /waiting/stop with 409 Conflict
        MvcResult startConflictRes = mockMvc.perform(post("/api/shipments/" + shipId + "/waiting/start")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isConflict())
                .andReturn();
        assertThat(startConflictRes.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .contains("Çatdırılmış və ya bağlanmış yükdə boşdayanma taymeri idarə oluna bilməz.");

        MvcResult stopConflictRes = mockMvc.perform(post("/api/shipments/" + shipId + "/waiting/stop")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isConflict())
                .andReturn();
        assertThat(stopConflictRes.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .contains("Çatdırılmış və ya bağlanmış yükdə boşdayanma taymeri idarə oluna bilməz.");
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

    private long createDriver(String token, String firstName, String email, String plate) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("firstName", firstName);
        body.put("lastName", "Sürücü");
        body.put("phone", "0501234567");
        body.put("email", email);
        body.put("vehiclePlate", plate);
        body.put("maxCapacity", 3000.0);
        body.put("shiftStart", "00:00:00");
        body.put("shiftEnd", "23:59:59");

        MvcResult res = mockMvc.perform(post("/api/drivers")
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
