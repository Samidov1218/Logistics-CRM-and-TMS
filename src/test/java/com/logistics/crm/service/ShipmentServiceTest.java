package com.logistics.crm.service;

import com.logistics.crm.config.AppProperties;
import com.logistics.crm.dto.CompleteDeliveryRequestDto;
import com.logistics.crm.dto.ShipmentRequestDto;
import com.logistics.crm.dto.ShipmentResponseDto;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.Customer;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.entity.User;
import com.logistics.crm.enums.Priority;
import com.logistics.crm.enums.Role;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.repository.CompanySettingsRepository;
import com.logistics.crm.repository.CustomerRepository;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.ShipmentHistoryRepository;
import com.logistics.crm.repository.ShipmentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ShipmentServiceTest {

    @Mock
    private ShipmentHistoryRepository historyRepository;
    @Mock
    private DriverRepository driverRepository;
    @Mock
    private CustomerRepository customerRepository;
    @Mock
    private ShipmentRepository shipmentRepository;
    @Mock
    private CurrentUserService currentUserService;
    @Mock
    private InvoiceService invoiceService;
    @Mock
    private CompanySettingsRepository companySettingsRepository;
    @Mock
    private TachographService tachographService;
    @Mock
    private DeliveryPhotoStorageService deliveryPhotoStorageService;
    @Mock
    private CompanyLogoStorageService companyLogoStorageService;

    private ShipmentService shipmentService;
    private Company company;
    private Customer customer;

    @BeforeEach
    void setUp() {
        AppProperties appProperties = new AppProperties(
                new AppProperties.Pricing(
                        new BigDecimal("1.20"),
                        new BigDecimal("0.10"),
                        new BigDecimal("5.00"),
                        new BigDecimal("1.30"),
                        "EUR"
                ),
                new AppProperties.Warehouse(40.4150, 49.8650)
        );
        // Fixed clock: 2026-06-15 23:30 Asia/Baku (19:30 UTC)
        Clock fixedClock = Clock.fixed(Instant.parse("2026-06-15T19:30:00Z"), ZoneId.of("Asia/Baku"));
        CompanySettingsService companySettingsService = new CompanySettingsService(
                companySettingsRepository, currentUserService, appProperties, companyLogoStorageService
        );
        PricingService pricingService = new PricingService();

        shipmentService = new ShipmentService(
                historyRepository,
                driverRepository,
                customerRepository,
                shipmentRepository,
                currentUserService,
                invoiceService,
                companySettingsService,
                pricingService,
                tachographService,
                deliveryPhotoStorageService,
                fixedClock
        );

        company = Company.builder().id(1L).name("Test Logistics").taxNumber("1234567890").isActive(true).build();
        customer = Customer.builder().id(10L).companyName("Buyer LLC").fullName("Tural Əliyev").email("t@buyer.az").company(company).build();
    }

    @Test
    void createShipmentShouldApplyPriorityMultiplierAndBigDecimalMath() {
        when(currentUserService.getCurrentCompany()).thenReturn(company);
        when(customerRepository.findByIdAndCompanyId(10L, 1L)).thenReturn(Optional.of(customer));
        when(shipmentRepository.existsByTrackingNumberAndCompanyId(any(), eq(1L))).thenReturn(false);
        when(shipmentRepository.save(any(Shipment.class))).thenAnswer(inv -> {
            Shipment s = inv.getArgument(0);
            s.setId(100L);
            return s;
        });

        ShipmentRequestDto normalReq = new ShipmentRequestDto(
                null, false, "Bakı", "Sumqayıt", 20.0, 10L, 40.5897, 49.6686, null, null, null, "NORMAL", "DELIVERY", null
        );
        ShipmentRequestDto urgentReq = new ShipmentRequestDto(
                null, false, "Bakı", "Sumqayıt", 20.0, 10L, 40.5897, 49.6686, null, null, null, "URGENT", "DELIVERY", null
        );

        ShipmentResponseDto normalRes = shipmentService.createShipment(normalReq);
        ShipmentResponseDto urgentRes = shipmentService.createShipment(urgentReq);

        assertThat(normalRes.getTrackingNumber()).startsWith("TRK-2026-");
        assertThat(normalRes.getPriority()).isEqualTo("NORMAL");
        assertThat(urgentRes.getPriority()).isEqualTo("URGENT");
        BigDecimal expectedUrgentCost = BigDecimal.valueOf(urgentRes.getDistanceKm())
                .multiply(new BigDecimal("1.20"))
                .multiply(Priority.URGENT.getMultiplier())
                .setScale(2, java.math.RoundingMode.HALF_UP);
        assertThat(urgentRes.getFreightCost()).isEqualByComparingTo(expectedUrgentCost);
        assertThat(urgentRes.getFreightCost()).isGreaterThan(normalRes.getFreightCost());
        assertThat(urgentRes.getFuelSurcharge())
                .isEqualByComparingTo(urgentRes.getFreightCost().multiply(new BigDecimal("0.10")).setScale(2, java.math.RoundingMode.HALF_UP));
    }

    @Test
    void createShipmentShouldApplyMinimumChargeWhenNoCoordinates() {
        when(currentUserService.getCurrentCompany()).thenReturn(company);
        when(customerRepository.findByIdAndCompanyId(10L, 1L)).thenReturn(Optional.of(customer));
        when(shipmentRepository.existsByTrackingNumberAndCompanyId(any(), eq(1L))).thenReturn(false);
        when(shipmentRepository.save(any(Shipment.class))).thenAnswer(inv -> inv.getArgument(0));

        ShipmentRequestDto req = new ShipmentRequestDto(
                "TRK-MIN-1", false, "Bakı", "Bakı", 5.0, 10L, null, null, null, null, null, null, null, null
        );
        ShipmentResponseDto res = shipmentService.createShipment(req);

        assertThat(res.getFreightCost()).isEqualByComparingTo("5.00");
        assertThat(res.getFuelSurcharge()).isEqualByComparingTo("0.50");
        assertThat(res.getPriority()).isEqualTo("NORMAL");
    }

    @Test
    void createShipmentShouldRejectInvalidPriority() {
        when(currentUserService.getCurrentCompany()).thenReturn(company);
        when(customerRepository.findByIdAndCompanyId(10L, 1L)).thenReturn(Optional.of(customer));

        ShipmentRequestDto req = new ShipmentRequestDto(
                null, false, "Bakı", "Gəncə", 10.0, 10L, null, null, null, null, null, "SUPER_FAST", null, null
        );

        assertThatThrownBy(() -> shipmentService.createShipment(req))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Yanlış prioritet dəyəri");
    }

    @Test
    void updateStatusShouldBlockInternationalStatusForDomesticShipment() {
        Shipment domestic = new Shipment();
        domestic.setId(5L);
        domestic.setStatus(ShipmentStatus.ON_ROUTE);
        domestic.setIsInternational(false);
        domestic.setCompany(company);

        when(currentUserService.getCurrentCompanyId()).thenReturn(1L);
        when(shipmentRepository.findByIdAndCompanyId(5L, 1L)).thenReturn(Optional.of(domestic));

        assertThatThrownBy(() -> shipmentService.updateShipmentStatus(5L, "TRANSIT"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Daxili daşımalarda");
    }

    @Test
    void assignDriverShouldAllowOvernightShiftAt2330AndCheckActiveWeight() {
        Shipment shipment = new Shipment();
        shipment.setId(7L);
        shipment.setStatus(ShipmentStatus.PENDING);
        shipment.setWeight(60.0);
        shipment.setCompany(company);
        shipment.setCustomer(customer);

        Driver nightDriver = Driver.builder()
                .id(2L)
                .firstName("Elvin")
                .lastName("Quliyev")
                .shiftStart(LocalTime.of(22, 0))
                .shiftEnd(LocalTime.of(6, 0))
                .isResting(false)
                .maxCapacity(100.0)
                .company(company)
                .build();

        when(currentUserService.getCurrentCompanyId()).thenReturn(1L);
        when(shipmentRepository.findByIdAndCompanyId(7L, 1L)).thenReturn(Optional.of(shipment));
        when(driverRepository.findByIdAndCompanyId(2L, 1L)).thenReturn(Optional.of(nightDriver));
        when(shipmentRepository.getTotalActiveWeightByDriverAndCompany(2L, 1L, ShipmentStatus.ACTIVE)).thenReturn(50.0);

        // 50 + 60 = 110 > 100 -> rejected by capacity (proving overnight shift at 23:30 PASSED!)
        assertThatThrownBy(() -> shipmentService.assignDriver(7L, 2L))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Tutum Xətası");
    }

    @Test
    void deleteShipmentShouldDeleteHistoryFirstAndRejectCompleted() {
        Shipment pending = new Shipment();
        pending.setId(8L);
        pending.setStatus(ShipmentStatus.PENDING);
        pending.setCompany(company);

        when(currentUserService.getCurrentCompanyId()).thenReturn(1L);
        when(shipmentRepository.findByIdAndCompanyId(8L, 1L)).thenReturn(Optional.of(pending));

        shipmentService.deleteShipment(8L);
        verify(historyRepository).deleteByShipmentId(8L);
        verify(shipmentRepository).delete(pending);

        Shipment completed = new Shipment();
        completed.setId(9L);
        completed.setStatus(ShipmentStatus.COMPLETED);
        completed.setCompany(company);
        when(shipmentRepository.findByIdAndCompanyId(9L, 1L)).thenReturn(Optional.of(completed));

        assertThatThrownBy(() -> shipmentService.deleteShipment(9L))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Tamamlanmış yük silinə bilməz");
    }

    @Test
    void shipmentCompletedTwentySecondsAfterCreationShouldNotBeLate() {
        // Yük yaradılma anı: 2026-06-15 23:30:00 (Asia/Baku)
        LocalDateTime createdAt = LocalDateTime.of(2026, 6, 15, 23, 30, 0);
        LocalDateTime completed20sLater = createdAt.plusSeconds(20);

        // 1) Nə scheduledAt, nə timeWindowEnd verilməyibsə -> mütləq isLate = false
        Shipment noDeadline = new Shipment();
        noDeadline.setId(21L);
        noDeadline.setCompany(company);
        noDeadline.setStatus(ShipmentStatus.ON_ROUTE);
        noDeadline.setCreatedAt(createdAt);
        assertThat(shipmentService.evaluateIsLate(noDeadline, completed20sLater)).isFalse();

        // 2) Yalnız gələcək scheduledAt verilmişdirsə (məs: 2 saat sonra) -> 20 saniyəyə tamamlanan yük gecikmir
        Shipment futureScheduled = new Shipment();
        futureScheduled.setId(22L);
        futureScheduled.setCompany(company);
        futureScheduled.setStatus(ShipmentStatus.ON_ROUTE);
        futureScheduled.setCreatedAt(createdAt);
        futureScheduled.setScheduledAt(createdAt.plusHours(2));
        assertThat(shipmentService.evaluateIsLate(futureScheduled, completed20sLater)).isFalse();

        // 3) Həm scheduledAt, həm timeWindowEnd verilmişdirsə -> scheduledAt.toLocalDate() + timeWindowEnd son vaxtdır
        Shipment bothFields = new Shipment();
        bothFields.setId(23L);
        bothFields.setCompany(company);
        bothFields.setStatus(ShipmentStatus.ON_ROUTE);
        bothFields.setCreatedAt(createdAt);
        bothFields.setScheduledAt(LocalDateTime.of(2026, 6, 15, 10, 0));
        bothFields.setTimeWindowEnd(LocalTime.of(23, 55));
        assertThat(shipmentService.evaluateIsLate(bothFields, completed20sLater)).isFalse();
        assertThat(shipmentService.evaluateIsLate(bothFields, LocalDateTime.of(2026, 6, 15, 23, 56))).isTrue();

        // 4) completeDelivery() axını: 20 saniyə sonra tamamlanan yük isLate=false qaytarır
        Clock clock20sLater = Clock.fixed(Instant.parse("2026-06-15T19:30:20Z"), ZoneId.of("Asia/Baku"));
        AppProperties appProperties = new AppProperties(
                new AppProperties.Pricing(
                        new BigDecimal("1.20"),
                        new BigDecimal("0.10"),
                        new BigDecimal("5.00"),
                        new BigDecimal("1.30"),
                        "EUR"
                ),
                new AppProperties.Warehouse(40.4150, 49.8650)
        );
        ShipmentService service20sLater = new ShipmentService(
                historyRepository,
                driverRepository,
                customerRepository,
                shipmentRepository,
                currentUserService,
                invoiceService,
                new CompanySettingsService(companySettingsRepository, currentUserService, appProperties, companyLogoStorageService),
                new PricingService(),
                tachographService,
                deliveryPhotoStorageService,
                clock20sLater
        );

        User adminUser = User.builder().id(1L).email("admin@test.az").role(Role.ADMIN).company(company).build();
        when(currentUserService.getCurrentCompanyId()).thenReturn(1L);
        when(currentUserService.getCurrentUser()).thenReturn(adminUser);
        when(shipmentRepository.findByIdAndCompanyId(21L, 1L)).thenReturn(Optional.of(noDeadline));
        when(shipmentRepository.save(any(Shipment.class))).thenAnswer(inv -> inv.getArgument(0));

        assertThatThrownBy(() -> service20sLater.completeDelivery(21L, null))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Təhvil alan");
        assertThatThrownBy(() -> service20sLater.completeDelivery(21L, new CompleteDeliveryRequestDto("   ", null, null)))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Təhvil alan");

        ShipmentResponseDto completedDto = service20sLater.completeDelivery(
                21L,
                new CompleteDeliveryRequestDto("Rəşad Məmmədov", null, null)
        );
        assertThat(completedDto.getStatus()).isEqualTo("COMPLETED");
        assertThat(completedDto.getReceiverName()).isEqualTo("Rəşad Məmmədov");
        assertThat(completedDto.getIsLate()).isFalse();
        assertThat(completedDto.getDeliveredAt()).isEqualTo(completed20sLater);
    }

    @Test
    void createShipmentShouldRejectPastDeadline() {
        when(currentUserService.getCurrentCompany()).thenReturn(company);
        when(customerRepository.findByIdAndCompanyId(10L, 1L)).thenReturn(Optional.of(customer));

        // Fixed clock: 2026-06-15 23:30 Asia/Baku -> 23:25 keçmişdədir!
        ShipmentRequestDto pastScheduledReq = new ShipmentRequestDto(
                null, false, "Bakı", "Gəncə", 10.0, 10L, null, null,
                LocalDateTime.of(2026, 6, 15, 23, 25), null, null, "NORMAL", "DELIVERY", null
        );
        assertThatThrownBy(() -> shipmentService.createShipment(pastScheduledReq))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("keçmişdə ola bilməz");

        // scheduledAt bugün + timeWindowEnd keçmiş saat (22:00 < 23:30) -> rədd edilməlidir!
        ShipmentRequestDto pastWindowReq = new ShipmentRequestDto(
                null, false, "Bakı", "Gəncə", 10.0, 10L, null, null,
                LocalDateTime.of(2026, 6, 15, 23, 50), null, LocalTime.of(22, 0), "NORMAL", "DELIVERY", null
        );
        assertThatThrownBy(() -> shipmentService.createShipment(pastWindowReq))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("keçmişdə ola bilməz");
    }
}
