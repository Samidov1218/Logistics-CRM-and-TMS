package com.logistics.crm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.logistics.crm.demo.DemoSimulatorService;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.repository.DriverRepository;
import org.junit.jupiter.api.AfterEach;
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
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:sqlite:target/telematics-automation-test.db",
        "spring.jpa.hibernate.ddl-auto=create-drop",
        "app.demo-simulator.enabled=true",
        "app.demo-simulator.tick-interval-ms=600000"
})
class TelematicsAutomationTests {

    private static final double ROME_LAT = 41.9028;
    private static final double ROME_LNG = 12.4964;
    private static final double BUDAPEST_LAT = 47.4979;
    private static final double BUDAPEST_LNG = 19.0402;
    private static final double VIENNA_LAT = 48.2082;
    private static final double VIENNA_LNG = 16.3738;
    private static final double ISTANBUL_LAT = 41.0082;
    private static final double ISTANBUL_LNG = 28.9784;
    private static final double MILAN_LAT = 45.4642;
    private static final double MILAN_LNG = 9.1900;
    private static final double BARCELONA_LAT = 41.3874;
    private static final double BARCELONA_LNG = 2.1686;
    private static final double LYON_LAT = 45.7640;
    private static final double LYON_LNG = 4.8357;
    private static final double LUXEMBOURG_LAT = 49.6116;
    private static final double LUXEMBOURG_LNG = 6.1319;

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private DriverRepository driverRepository;

    @Autowired
    private DemoSimulatorService demoSimulatorService;

    private static String sharedAdminToken;
    private static Long sharedCustomerId;

    @BeforeAll
    static void cleanDb() {
        sharedAdminToken = null;
        sharedCustomerId = null;
        File db = new File("target/telematics-automation-test.db");
        if (db.exists()) {
            db.delete();
        }
    }

    private void ensureSharedCompany() throws Exception {
        if (sharedAdminToken == null) {
            sharedAdminToken = registerCompany("Euro Telematics TMS", "7400000099", "admin@eurotel-shared.az", "pass123");
            sharedCustomerId = createCustomer(sharedAdminToken, "Euro Cargo GmbH", "client@eurotel-shared.az");
        }
    }

    @AfterEach
    void clearSessions() {
        demoSimulatorService.clearAllSessions();
    }

    @Test
    void multiStopPickupGeofenceShouldAutoTransitionOnlyMatchingOriginToOnRoute() throws Exception {
        ensureSharedCompany();
        String adminToken = sharedAdminToken;
        long customerId = sharedCustomerId;
        createDriverStaff(adminToken, "driver1@eurotel.az", "drv123", "Rəşad", "Həsənov", "+994501112201", "99-ET-101");
        String driverToken = login("driver1@eurotel.az", "drv123");
        long driverId = findDriverByEmail("driver1@eurotel.az").getId();

        // 1. İki yük yaradıb eyni sürücüyə təyin edirik: Roma -> Budapeşt və Vyana -> İstanbul
        long romeBudapestId = createShipment(adminToken, customerId, "Roma", "Budapeşt",
                ROME_LAT, ROME_LNG, BUDAPEST_LAT, BUDAPEST_LNG, 500.0);
        long viennaIstanbulId = createShipment(adminToken, customerId, "Vyana", "İstanbul",
                VIENNA_LAT, VIENNA_LNG, ISTANBUL_LAT, ISTANBUL_LNG, 600.0);

        assignDriver(adminToken, romeBudapestId, driverId);
        assignDriver(adminToken, viennaIstanbulId, driverId);

        // Hər ikisi başlanğıcda SCHEDULED olmalıdır
        assertThat(getShipment(adminToken, romeBudapestId).get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(getShipment(adminToken, viennaIstanbulId).get("status").asText()).isEqualTo("SCHEDULED");

        // 2. Sürücü Romada 70 km/saat sürətlə hərəkətə başlayır (~1 km Romadan aralı)
        updateMyLocation(driverToken, 41.9100, 12.5020, 70.0);

        // Yalnız Roma -> Budapeşt avtomatik ON_ROUTE olmalı, Vyana -> İstanbul hələ SCHEDULED qalmalıdır
        JsonNode romeAfterMove = getShipment(adminToken, romeBudapestId);
        JsonNode viennaAfterMove = getShipment(adminToken, viennaIstanbulId);

        assertThat(romeAfterMove.get("status").asText()).isEqualTo("ON_ROUTE");
        assertThat(viennaAfterMove.get("status").asText()).isEqualTo("SCHEDULED");

        List<String> romeHistory = getHistoryDescriptions(adminToken, romeBudapestId);
        assertThat(romeHistory).anyMatch(d -> d.contains("avtomatik yola çıxış"));
        List<String> viennaHistoryBefore = getHistoryDescriptions(adminToken, viennaIstanbulId);
        assertThat(viennaHistoryBefore).noneMatch(d -> d.contains("avtomatik yola çıxış"));

        // 3. Sürücü Vyananın 5 km geofence-inə daxil olur (~1.5 km Vyanadan)
        updateMyLocation(driverToken, 48.2180, 16.3820, 72.0);

        JsonNode viennaAfterPickup = getShipment(adminToken, viennaIstanbulId);
        assertThat(viennaAfterPickup.get("status").asText()).isEqualTo("ON_ROUTE");

        List<String> viennaHistoryAfter = getHistoryDescriptions(adminToken, viennaIstanbulId);
        assertThat(viennaHistoryAfter).anyMatch(d -> d.contains("avtomatik yola çıxış"));
    }

    @Test
    void aetrRestStartAndEndShouldReflectOnScheduledShipmentBadgeAndTimeline() throws Exception {
        ensureSharedCompany();
        String adminToken = sharedAdminToken;
        long customerId = sharedCustomerId;
        createDriverStaff(adminToken, "driver2@aetrtel.az", "drv123", "Elçin", "Məmmədov", "+994501112202", "99-ET-202");
        String driverToken = login("driver2@aetrtel.az", "drv123");
        long driverId = findDriverByEmail("driver2@aetrtel.az").getId();

        long shipmentId = createShipment(adminToken, customerId, "Roma", "Budapeşt",
                ROME_LAT, ROME_LNG, BUDAPEST_LAT, BUDAPEST_LNG, 400.0);
        assignDriver(adminToken, shipmentId, driverId);

        // "Yola çıx" basılmayıb -> status SCHEDULED, driverResting false
        JsonNode beforeRest = getShipment(adminToken, shipmentId);
        assertThat(beforeRest.get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(beforeRest.get("driverResting").asBoolean()).isFalse();
        assertThat(beforeRest.get("driverRestStartedAt").isNull()).isTrue();

        // Sürücü AETR istirahətinə çıxır
        mockMvc.perform(put("/api/tachograph/my/start-rest")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk());

        JsonNode duringRest = getShipment(adminToken, shipmentId);
        assertThat(duringRest.get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(duringRest.get("driverResting").asBoolean()).isTrue();
        assertThat(duringRest.get("driverRestStartedAt").isNull()).isFalse();

        List<String> historyDuringRest = getHistoryDescriptions(adminToken, shipmentId);
        assertThat(historyDuringRest).anyMatch(d -> d.contains("Sürücü AETR istirahətinə çıxdı"));

        // Sürücü AETR istirahətini bitirir
        mockMvc.perform(put("/api/tachograph/my/end-rest")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk());

        JsonNode afterRest = getShipment(adminToken, shipmentId);
        assertThat(afterRest.get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(afterRest.get("driverResting").asBoolean()).isFalse();
        assertThat(afterRest.get("driverRestStartedAt").isNull()).isTrue();

        List<String> historyAfterRest = getHistoryDescriptions(adminToken, shipmentId);
        assertThat(historyAfterRest).anyMatch(d ->
                d.contains("Sürücü AETR istirahətini bitirdi") && d.contains("dəq) — daşıma davam edir."));
    }

    @Test
    void destinationArrivalGeofenceShouldRecordArrivalOnceWithoutAutoCompletingAndSupportSegmentCrossing() throws Exception {
        ensureSharedCompany();
        String adminToken = sharedAdminToken;
        long customerId = sharedCustomerId;
        createDriverStaff(adminToken, "driver3@arrgeo.az", "drv123", "Tural", "Quliyev", "+994501112203", "99-ET-303");
        String driverToken = login("driver3@arrgeo.az", "drv123");
        long driverId = findDriverByEmail("driver3@arrgeo.az").getId();

        long shipmentId = createShipment(adminToken, customerId, "Roma", "Budapeşt",
                ROME_LAT, ROME_LNG, BUDAPEST_LAT, BUDAPEST_LNG, 450.0);
        assignDriver(adminToken, shipmentId, driverId);

        // Romadan çıxış -> avtomatik ON_ROUTE
        updateMyLocation(driverToken, ROME_LAT + 0.005, ROME_LNG + 0.005, 75.0);
        JsonNode onRoute = getShipment(adminToken, shipmentId);
        assertThat(onRoute.get("status").asText()).isEqualTo("ON_ROUTE");
        assertThat(onRoute.get("arrivedAtDestinationAt").isNull()).isTrue();

        // Xətt parçası (prev -> new) Budapeştin üstündən keçir (hər iki uc > 2 km aralı, amma ortası Budapeştdir!)
        updateMyLocation(driverToken, BUDAPEST_LAT - 0.05, BUDAPEST_LNG - 0.05, 65.0);
        assertThat(getShipment(adminToken, shipmentId).get("arrivedAtDestinationAt").isNull()).isTrue();

        updateMyLocation(driverToken, BUDAPEST_LAT + 0.05, BUDAPEST_LNG + 0.05, 65.0);

        JsonNode arrived = getShipment(adminToken, shipmentId);
        assertThat(arrived.get("arrivedAtDestinationAt").isNull()).isFalse();
        // Status avtomatik COMPLETED olmamalıdır (boşaltma/POD manual qalır)
        assertThat(arrived.get("status").asText()).isEqualTo("ON_ROUTE");

        List<String> historyOnce = getHistoryDescriptions(adminToken, shipmentId);
        long arrivalCount1 = historyOnce.stream()
                .filter(d -> d.contains("təyinat məntəqəsinə çatdı") && d.contains("boşaltma gözlənilir"))
                .count();
        assertThat(arrivalCount1).isEqualTo(1);

        // Təkrar GPS yenilənmələri Budapeşt daxilində dublikat tarixçə yaratmamalıdır
        updateMyLocation(driverToken, BUDAPEST_LAT, BUDAPEST_LNG, 10.0);
        updateMyLocation(driverToken, BUDAPEST_LAT + 0.001, BUDAPEST_LNG + 0.001, 5.0);

        List<String> historyAfterRepeats = getHistoryDescriptions(adminToken, shipmentId);
        long arrivalCount2 = historyAfterRepeats.stream()
                .filter(d -> d.contains("təyinat məntəqəsinə çatdı") && d.contains("boşaltma gözlənilir"))
                .count();
        assertThat(arrivalCount2).isEqualTo(1);
    }

    @Test
    void demoSimulatorShouldPauseAtDeliveryStopUntilCompletedOrManuallyResumed() throws Exception {
        ensureSharedCompany();
        String adminToken = sharedAdminToken;
        long customerId = sharedCustomerId;
        createDriverStaff(adminToken, "driver4@simpause.az", "drv123", "Orxan", "Rəhimov", "+994501112204", "99-ET-404");
        String driverToken = login("driver4@simpause.az", "drv123");
        long driverId = findDriverByEmail("driver4@simpause.az").getId();

        // 2 dayanacaqlı marşrut: Roma -> Budapeşt (1-ci yük) və Roma -> İstanbul (2-ci yük)
        long s1Id = createShipment(adminToken, customerId, "Roma", "Budapeşt",
                ROME_LAT, ROME_LNG, BUDAPEST_LAT, BUDAPEST_LNG, 350.0);
        long s2Id = createShipment(adminToken, customerId, "Roma", "İstanbul",
                ROME_LAT, ROME_LNG, ISTANBUL_LAT, ISTANBUL_LNG, 400.0);
        assignDriver(adminToken, s1Id, driverId);
        assignDriver(adminToken, s2Id, driverId);

        List<Map<String, Double>> points = List.of(
                Map.of("lat", ROME_LAT, "lng", ROME_LNG),
                Map.of("lat", BUDAPEST_LAT, "lng", BUDAPEST_LNG),
                Map.of("lat", ISTANBUL_LAT, "lng", ISTANBUL_LNG)
        );

        mockMvc.perform(post("/api/demo/simulator/start")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("points", points))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("RUNNING"));

        // Tick 1: Roma nöqtəsi -> hər iki yük avtomatik ON_ROUTE olur
        demoSimulatorService.tick();
        assertThat(getShipment(adminToken, s1Id).get("status").asText()).isEqualTo("ON_ROUTE");
        assertThat(getShipment(adminToken, s2Id).get("status").asText()).isEqualTo("ON_ROUTE");

        // Tick 2: Budapeşt (1-ci təyinat) -> PAUSED_AT_STOP, speed = 0.0, awaitingDeliveryShipmentIds = [s1Id]
        demoSimulatorService.tick();
        JsonNode atBudapest = getShipment(adminToken, s1Id);
        assertThat(atBudapest.get("arrivedAtDestinationAt").isNull()).isFalse();
        assertThat(atBudapest.get("status").asText()).isEqualTo("ON_ROUTE");

        Driver pausedDriver = driverRepository.findById(driverId).orElseThrow();
        assertThat(pausedDriver.getCurrentLatitude()).isEqualTo(BUDAPEST_LAT);
        assertThat(pausedDriver.getCurrentSpeedKmh()).isEqualTo(0.0);

        MvcResult statusRes = mockMvc.perform(get("/api/demo/simulator/status")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("PAUSED_AT_STOP"))
                .andExpect(jsonPath("$.awaitingDeliveryShipmentIds[0]").value(s1Id))
                .andReturn();
        JsonNode statusJson = objectMapper.readTree(statusRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(statusJson.get("pausedAtStopLabel").asText()).contains("Budapeşt");

        // Tick 3 və Tick 4: 1-ci yük hələ çatdırılmayıb -> maşın irəli GETMƏMƏLİDİR
        demoSimulatorService.tick();
        demoSimulatorService.tick();
        Driver stillWaiting = driverRepository.findById(driverId).orElseThrow();
        assertThat(stillWaiting.getCurrentLatitude()).isEqualTo(BUDAPEST_LAT);
        assertThat(stillWaiting.getCurrentLongitude()).isEqualTo(BUDAPEST_LNG);
        assertThat(stillWaiting.getCurrentSpeedKmh()).isEqualTo(0.0);

        // 1-ci yük çatdırılır (complete-delivery)
        mockMvc.perform(put("/api/shipments/" + s1Id + "/complete-delivery")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "László Nagy"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));

        // Növbəti tick: avtomatik RUNNING olub 2-ci ünvana (İstanbul) irəliləməlidir!
        demoSimulatorService.tick();
        Driver atIstanbul = driverRepository.findById(driverId).orElseThrow();
        assertThat(atIstanbul.getCurrentLatitude()).isEqualTo(ISTANBUL_LAT);
        assertThat(atIstanbul.getCurrentLongitude()).isEqualTo(ISTANBUL_LNG);
        // İstanbulda 2-ci yük çatdığı üçün PAUSED_AT_STOP-a düşür və speed 0.0 olur
        mockMvc.perform(get("/api/demo/simulator/status")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("PAUSED_AT_STOP"))
                .andExpect(jsonPath("$.awaitingDeliveryShipmentIds[0]").value(s2Id));

        // Manual resume (ötürmə) testi: 2-ci sürücü ilə 1-ci ünvanda çatdırılmadan resume basılanda yenidən ilişmədən davam etməlidir
        createDriverStaff(adminToken, "driver4b@simpause.az", "drv123", "Namiq", "Vəliyev", "+994501112244", "99-ET-405");
        String driver2Token = login("driver4b@simpause.az", "drv123");
        long driver2Id = findDriverByEmail("driver4b@simpause.az").getId();

        long skipS1 = createShipment(adminToken, customerId, "Roma", "Budapeşt",
                ROME_LAT, ROME_LNG, BUDAPEST_LAT, BUDAPEST_LNG, 200.0);
        assignDriver(adminToken, skipS1, driver2Id);

        List<Map<String, Double>> skipPoints = List.of(
                Map.of("lat", ROME_LAT, "lng", ROME_LNG),
                Map.of("lat", BUDAPEST_LAT, "lng", BUDAPEST_LNG),
                Map.of("lat", BUDAPEST_LAT + 0.001, "lng", BUDAPEST_LNG + 0.001),
                Map.of("lat", ISTANBUL_LAT, "lng", ISTANBUL_LNG)
        );
        mockMvc.perform(post("/api/demo/simulator/start")
                        .header("Authorization", "Bearer " + driver2Token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("points", skipPoints))))
                .andExpect(status().isOk());

        demoSimulatorService.tick(); // Roma -> ON_ROUTE
        demoSimulatorService.tick(); // Budapeşt -> PAUSED_AT_STOP
        mockMvc.perform(get("/api/demo/simulator/status")
                        .header("Authorization", "Bearer " + driver2Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("PAUSED_AT_STOP"));

        // Manual resume -> RUNNING (handledArrivalShipmentIds qaldığı üçün Budapeşt ətrafında təkrar ilişməməlidir!)
        mockMvc.perform(post("/api/demo/simulator/resume")
                        .header("Authorization", "Bearer " + driver2Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("RUNNING"))
                .andExpect(jsonPath("$.awaitingDeliveryShipmentIds").isEmpty());

        demoSimulatorService.tick(); // Budapeşt + 0.001 (hələ 2 km içində, amma artıq handled!) -> RUNNING qalır!
        mockMvc.perform(get("/api/demo/simulator/status")
                        .header("Authorization", "Bearer " + driver2Token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("RUNNING"));

        demoSimulatorService.tick(); // İstanbul -> COMPLETED
        Driver d2Final = driverRepository.findById(driver2Id).orElseThrow();
        assertThat(d2Final.getCurrentLatitude()).isEqualTo(ISTANBUL_LAT);
    }

    @Test
    void optimizedRouteShouldStartFromCurrentLocationAfterFirstDeliveryWithoutRePickup() throws Exception {
        ensureSharedCompany();
        String adminToken = sharedAdminToken;
        long customerId = sharedCustomerId;
        createDriverStaff(adminToken, "driver5@curloc.az", "drv123", "Fərid", "Səfərov", "+994501112205", "99-ET-505");
        String driverToken = login("driver5@curloc.az", "drv123");
        long driverId = findDriverByEmail("driver5@curloc.az").getId();

        // 1-ci yük: Roma -> Budapeşt; 2-ci yük: Roma -> İstanbul
        long s1Id = createShipment(adminToken, customerId, "Roma", "Budapeşt",
                ROME_LAT, ROME_LNG, BUDAPEST_LAT, BUDAPEST_LNG, 300.0);
        long s2Id = createShipment(adminToken, customerId, "Roma", "İstanbul",
                ROME_LAT, ROME_LNG, ISTANBUL_LAT, ISTANBUL_LNG, 350.0);
        assignDriver(adminToken, s1Id, driverId);
        assignDriver(adminToken, s2Id, driverId);

        // Sürücü Romadan çıxır -> hər iki yük ON_ROUTE olur
        updateMyLocation(driverToken, ROME_LAT, ROME_LNG, 70.0);
        assertThat(getShipment(adminToken, s1Id).get("status").asText()).isEqualTo("ON_ROUTE");
        assertThat(getShipment(adminToken, s2Id).get("status").asText()).isEqualTo("ON_ROUTE");

        // Sürücü Budapeştə çatır və 1-ci yükü təhvil verir (COMPLETED)
        updateMyLocation(driverToken, BUDAPEST_LAT, BUDAPEST_LNG, 60.0);
        mockMvc.perform(put("/api/shipments/" + s1Id + "/complete-delivery")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "László Nagy"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));

        // İndi 2-ci yük artıq ON_ROUTE-dur, sürücü GPS-i Budapeştdədir ->
        // Marşrut Romadan yox, CURRENT_LOCATION (Budapeşt)-dən başlamalı və 2-ci yük üçün PICKUP yaratmamalıdır!
        MvcResult routeRes = mockMvc.perform(get("/api/drivers/" + driverId + "/optimized-route")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode route = objectMapper.readTree(routeRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(route.get("startSource").asText()).isEqualTo("CURRENT_LOCATION");
        assertThat(route.get("startLatitude").asDouble()).isEqualTo(BUDAPEST_LAT);
        assertThat(route.get("startLongitude").asDouble()).isEqualTo(BUDAPEST_LNG);
        assertThat(route.get("totalStops").asInt()).isEqualTo(1);
        assertThat(route.get("stops").get(0).get("stopType").asText()).isEqualTo("DELIVERY");
        assertThat(route.get("stops").get(0).get("shipmentId").asLong()).isEqualTo(s2Id);
        assertThat(route.get("stops").get(0).get("destination").asText()).isEqualTo("İstanbul");
    }

    @Test
    void optimizedRouteShouldPreserveOriginPickupWhenNoShipmentInTransitAndNoActiveSimulation() throws Exception {
        ensureSharedCompany();
        String adminToken = sharedAdminToken;
        long customerId = sharedCustomerId;
        createDriverStaff(adminToken, "driver6@origcompat.az", "drv123", "Samir", "Əhmədov", "+994501112206", "99-ET-606");
        String driverToken = login("driver6@origcompat.az", "drv123");
        long driverId = findDriverByEmail("driver6@origcompat.az").getId();

        // Sürücünün bazada əvvəlki günlərdən qalma köhnə Bakı GPS koordinatı var (heç bir yük yolda deyil, simulyator işləmir)
        updateMyLocation(driverToken, 40.4093, 49.8671, 0.0);

        // Yeni planlı (SCHEDULED) Roma -> Budapeşt yükü təyin edilir
        long shipmentId = createShipment(adminToken, customerId, "Roma", "Budapeşt",
                ROME_LAT, ROME_LNG, BUDAPEST_LAT, BUDAPEST_LNG, 500.0);
        assignDriver(adminToken, shipmentId, driverId);

        MvcResult routeRes = mockMvc.perform(get("/api/drivers/" + driverId + "/optimized-route")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andReturn();

        JsonNode route = objectMapper.readTree(routeRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(route.get("startSource").asText()).isEqualTo("ORIGIN_PICKUP");
        assertThat(route.get("startPointName").asText()).isEqualTo("Roma");
        assertThat(route.get("startLatitude").asDouble()).isEqualTo(ROME_LAT);
        assertThat(route.get("startLongitude").asDouble()).isEqualTo(ROME_LNG);
        assertThat(route.get("totalStops").asInt()).isEqualTo(1);
        assertThat(route.get("stops").get(0).get("stopType").asText()).isEqualTo("DELIVERY");
        assertThat(route.get("stops").get(0).get("destination").asText()).isEqualTo("Budapeşt");
    }

    @Test
    void multiStopSameCityHandoverIstanbulBarcelonaLuxembourgShouldPauseWaitCompleteAndAutoStartSecondShipment() throws Exception {
        ensureSharedCompany();
        String adminToken = sharedAdminToken;
        long customerId = sharedCustomerId;
        createDriverStaff(adminToken, "driver7@handover.az", "drv123", "Kamran", "Əliyev", "+994501112207", "99-ET-707");
        String driverToken = login("driver7@handover.az", "drv123");
        long driverId = findDriverByEmail("driver7@handover.az").getId();

        // 1. Eyni sürücüdə 1-ci yük (İstanbul -> Barselona) və 2-ci yük (Barselona -> Lüksemburq)
        long s1Id = createShipment(adminToken, customerId, "İstanbul", "Barselona",
                ISTANBUL_LAT, ISTANBUL_LNG, BARCELONA_LAT, BARCELONA_LNG, 800.0);
        long s2Id = createShipment(adminToken, customerId, "Barselona", "Lüksemburq",
                BARCELONA_LAT, BARCELONA_LNG, LUXEMBOURG_LAT, LUXEMBOURG_LNG, 750.0);
        assignDriver(adminToken, s1Id, driverId);
        assignDriver(adminToken, s2Id, driverId);

        assertThat(getShipment(adminToken, s1Id).get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(getShipment(adminToken, s2Id).get("status").asText()).isEqualTo("SCHEDULED");

        // Uzun məsafəli seqmentli marşrut: İstanbul -> Milan -> Barselona (dəqiq dayanacaq) -> Lyon -> Lüksemburq (dəqiq dayanacaq)
        List<Map<String, Double>> points = List.of(
                Map.of("lat", ISTANBUL_LAT, "lng", ISTANBUL_LNG),
                Map.of("lat", MILAN_LAT, "lng", MILAN_LNG),
                Map.of("lat", BARCELONA_LAT, "lng", BARCELONA_LNG),
                Map.of("lat", LYON_LAT, "lng", LYON_LNG),
                Map.of("lat", LUXEMBOURG_LAT, "lng", LUXEMBOURG_LNG)
        );
        List<Map<String, Double>> stopPoints = List.of(
                Map.of("lat", BARCELONA_LAT, "lng", BARCELONA_LNG)
        );

        mockMvc.perform(post("/api/demo/simulator/start")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "points", points,
                                "stopPoints", stopPoints
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("RUNNING"));

        // 2. İstanbuldan tərpənəndə: 1-ci yük avtomatik ON_ROUTE olur, 2-ci yük SCHEDULED qalır
        demoSimulatorService.tick(); // İstanbul
        assertThat(getShipment(adminToken, s1Id).get("status").asText()).isEqualTo("ON_ROUTE");
        assertThat(getShipment(adminToken, s2Id).get("status").asText()).isEqualTo("SCHEDULED");
        assertThat(getHistoryDescriptions(adminToken, s1Id))
                .anyMatch(d -> d.contains("Nəqliyyat vasitəsi hərəkətə başladı — avtomatik yola çıxış qeydə alındı."));

        demoSimulatorService.tick(); // Milan (aralıq magistral nöqtəsi)
        assertThat(getShipment(adminToken, s1Id).get("arrivedAtDestinationAt").isNull()).isTrue();
        assertThat(getShipment(adminToken, s2Id).get("status").asText()).isEqualTo("SCHEDULED");

        // 3. Barselonaya çatanda: 1-ci yükdə arrivedAtDestinationAt dolur, simulyator PAUSED_AT_STOP olur (speed = 0),
        //    2-ci yük hələ SCHEDULED qalır və növbəti tick-lərdə maşın irəli getmir
        demoSimulatorService.tick(); // Barselona
        JsonNode s1AtBarcelona = getShipment(adminToken, s1Id);
        JsonNode s2AtBarcelona = getShipment(adminToken, s2Id);
        assertThat(s1AtBarcelona.get("arrivedAtDestinationAt").isNull()).isFalse();
        assertThat(s1AtBarcelona.get("status").asText()).isEqualTo("ON_ROUTE");
        assertThat(s2AtBarcelona.get("status").asText()).isEqualTo("SCHEDULED");

        Driver pausedAtBarcelona = driverRepository.findById(driverId).orElseThrow();
        assertThat(pausedAtBarcelona.getCurrentLatitude()).isEqualTo(BARCELONA_LAT);
        assertThat(pausedAtBarcelona.getCurrentLongitude()).isEqualTo(BARCELONA_LNG);
        assertThat(pausedAtBarcelona.getCurrentSpeedKmh()).isEqualTo(0.0);

        MvcResult pausedRes = mockMvc.perform(get("/api/demo/simulator/status")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("PAUSED_AT_STOP"))
                .andExpect(jsonPath("$.awaitingDeliveryShipmentIds[0]").value(s1Id))
                .andReturn();
        assertThat(objectMapper.readTree(pausedRes.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("pausedAtStopLabel").asText()).contains("Barselona");

        // Növbəti tick-lərdə 1-ci yük tamamlanmadığı üçün maşın Barselonada qalmalı, irəli getməməlidir
        demoSimulatorService.tick();
        demoSimulatorService.tick();
        Driver stillAtBarcelona = driverRepository.findById(driverId).orElseThrow();
        assertThat(stillAtBarcelona.getCurrentLatitude()).isEqualTo(BARCELONA_LAT);
        assertThat(stillAtBarcelona.getCurrentLongitude()).isEqualTo(BARCELONA_LNG);
        assertThat(stillAtBarcelona.getCurrentSpeedKmh()).isEqualTo(0.0);
        assertThat(getShipment(adminToken, s2Id).get("status").asText()).isEqualTo("SCHEDULED");

        // 4. 1-ci yükdə boşdayanma taymeri açılıb bağlana bilir, sonra completeDelivery edilir
        MvcResult waitStartRes = mockMvc.perform(post("/api/shipments/" + s1Id + "/waiting/start")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode waitStartedJson = objectMapper.readTree(waitStartRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(waitStartedJson.get("waitingStartedAt").isNull()).isFalse();
        assertThat(waitStartedJson.get("waitingEndedAt").isNull()).isTrue();

        MvcResult waitStopRes = mockMvc.perform(post("/api/shipments/" + s1Id + "/waiting/stop")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode waitStoppedJson = objectMapper.readTree(waitStopRes.getResponse().getContentAsString(StandardCharsets.UTF_8));
        assertThat(waitStoppedJson.get("waitingEndedAt").isNull()).isFalse();

        mockMvc.perform(put("/api/shipments/" + s1Id + "/complete-delivery")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("receiverName", "Carlos Garcia"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("COMPLETED"));

        // 5. Növbəti tick-də simulyator avtomatik RUNNING olur, Barselonadan Lüksemburqa tərpənən addımda 2-ci yük avtomatik ON_ROUTE olur
        demoSimulatorService.tick(); // Lyon istiqamətinə tərpəniş (prev = Barselona, speed = 72)
        mockMvc.perform(get("/api/demo/simulator/status")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("RUNNING"));

        Driver departingBarcelona = driverRepository.findById(driverId).orElseThrow();
        assertThat(departingBarcelona.getCurrentLatitude()).isEqualTo(LYON_LAT);
        assertThat(departingBarcelona.getCurrentLongitude()).isEqualTo(LYON_LNG);

        JsonNode s2OnRoute = getShipment(adminToken, s2Id);
        assertThat(s2OnRoute.get("status").asText()).isEqualTo("ON_ROUTE");
        assertThat(s2OnRoute.get("arrivedAtDestinationAt").isNull()).isTrue();
        assertThat(getHistoryDescriptions(adminToken, s2Id))
                .anyMatch(d -> d.contains("Nəqliyyat vasitəsi hərəkətə başladı — avtomatik yola çıxış qeydə alındı."));

        // 6. Lüksemburqa çatanda 2-ci yükdə arrivedAtDestinationAt dolur və simulyator yenidən PAUSED_AT_STOP olur
        demoSimulatorService.tick(); // Lüksemburq
        JsonNode s2AtLuxembourg = getShipment(adminToken, s2Id);
        assertThat(s2AtLuxembourg.get("arrivedAtDestinationAt").isNull()).isFalse();
        assertThat(s2AtLuxembourg.get("status").asText()).isEqualTo("ON_ROUTE");

        Driver pausedAtLuxembourg = driverRepository.findById(driverId).orElseThrow();
        assertThat(pausedAtLuxembourg.getCurrentLatitude()).isEqualTo(LUXEMBOURG_LAT);
        assertThat(pausedAtLuxembourg.getCurrentLongitude()).isEqualTo(LUXEMBOURG_LNG);
        assertThat(pausedAtLuxembourg.getCurrentSpeedKmh()).isEqualTo(0.0);

        MvcResult luxStatusRes = mockMvc.perform(get("/api/demo/simulator/status")
                        .header("Authorization", "Bearer " + driverToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("PAUSED_AT_STOP"))
                .andExpect(jsonPath("$.awaitingDeliveryShipmentIds[0]").value(s2Id))
                .andReturn();
        assertThat(objectMapper.readTree(luxStatusRes.getResponse().getContentAsString(StandardCharsets.UTF_8))
                .get("pausedAtStopLabel").asText()).contains("Lüksemburq");
    }

    // ==================== KÖMƏKÇİ METODLAR ====================

    private String registerCompany(String companyName, String taxNumber, String adminEmail, String adminPassword) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("companyName", companyName);
        body.put("taxNumber", taxNumber);
        body.put("adminEmail", adminEmail);
        body.put("adminPassword", adminPassword);

        MvcResult res = mockMvc.perform(post("/api/auth/register-company")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("token").asText();
    }

    private long createCustomer(String adminToken, String companyName, String email) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("companyName", companyName);
        body.put("fullName", "Əlaqə Şəxsi");
        body.put("email", email);
        body.put("phone", "+994501112299");
        body.put("address", "Avropa");

        MvcResult res = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("id").asLong();
    }

    private void createDriverStaff(String adminToken, String email, String password,
                                   String firstName, String lastName, String phone, String plate) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("email", email);
        body.put("password", password);
        body.put("role", "DRIVER");
        body.put("firstName", firstName);
        body.put("lastName", lastName);
        body.put("phone", phone);
        body.put("vehiclePlate", plate);
        body.put("maxCapacity", 20000.0);

        mockMvc.perform(post("/api/staff")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated());
    }

    private String login(String email, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("email", email, "password", password))))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("token").asText();
    }

    private Driver findDriverByEmail(String email) {
        return driverRepository.findAll().stream()
                .filter(d -> email.equals(d.getEmail()))
                .findFirst()
                .orElseThrow();
    }

    private long createShipment(String adminToken, long customerId, String origin, String destination,
                                double originLat, double originLng, double destLat, double destLng,
                                double weight) throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("isInternational", true);
        body.put("origin", origin);
        body.put("destination", destination);
        body.put("weight", weight);
        body.put("customerId", customerId);
        body.put("originLatitude", originLat);
        body.put("originLongitude", originLng);
        body.put("latitude", destLat);
        body.put("longitude", destLng);
        body.put("priority", "NORMAL");
        body.put("type", "DELIVERY");

        MvcResult res = mockMvc.perform(post("/api/shipments")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isCreated())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8)).get("id").asLong();
    }

    private void assignDriver(String adminToken, long shipmentId, long driverId) throws Exception {
        mockMvc.perform(put("/api/shipments/" + shipmentId + "/assign-driver/" + driverId)
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk());
    }

    private void updateMyLocation(String driverToken, double lat, double lng, double speedKmh) throws Exception {
        Map<String, Object> body = Map.of(
                "latitude", lat,
                "longitude", lng,
                "speedKmh", speedKmh
        );
        mockMvc.perform(post("/api/drivers/my/location")
                        .header("Authorization", "Bearer " + driverToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().isOk());
    }

    private JsonNode getShipment(String token, long shipmentId) throws Exception {
        MvcResult res = mockMvc.perform(get("/api/shipments/" + shipmentId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
    }

    private List<String> getHistoryDescriptions(String token, long shipmentId) throws Exception {
        MvcResult res = mockMvc.perform(get("/api/shipments/" + shipmentId + "/history")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        JsonNode arr = objectMapper.readTree(res.getResponse().getContentAsString(StandardCharsets.UTF_8));
        List<String> descriptions = new ArrayList<>();
        for (JsonNode node : arr) {
            if (node.hasNonNull("description")) {
                descriptions.add(node.get("description").asText());
            }
        }
        return descriptions;
    }
}
