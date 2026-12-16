package com.logistics.crm.service;

import com.logistics.crm.dto.CompleteDeliveryRequestDto;
import com.logistics.crm.dto.DriverDto;
import com.logistics.crm.dto.ShipmentEstimateRequestDto;
import com.logistics.crm.dto.ShipmentEstimateResponseDto;
import com.logistics.crm.dto.ShipmentHistoryDto;
import com.logistics.crm.dto.ShipmentRequestDto;
import com.logistics.crm.dto.ShipmentResponseDto;
import com.logistics.crm.dto.ShipmentUpdateRequestDto;
import com.logistics.crm.dto.meta.EnumMetadataResponseDto;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.CompanySettings;
import com.logistics.crm.entity.Customer;
import com.logistics.crm.entity.Driver;
import com.logistics.crm.entity.Shipment;
import com.logistics.crm.entity.ShipmentHistory;
import com.logistics.crm.entity.User;
import com.logistics.crm.enums.Priority;
import com.logistics.crm.enums.Role;
import com.logistics.crm.enums.ShipmentStatus;
import com.logistics.crm.enums.ShipmentType;
import com.logistics.crm.repository.CustomerRepository;
import com.logistics.crm.repository.DriverRepository;
import com.logistics.crm.repository.ShipmentHistoryRepository;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.repository.spec.ShipmentSpecification;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ShipmentService {

    private final ShipmentHistoryRepository historyRepository;
    private final DriverRepository driverRepository;
    private final CustomerRepository customerRepository;
    private final ShipmentRepository shipmentRepository;
    private final CurrentUserService currentUserService;
    private final InvoiceService invoiceService;
    private final CompanySettingsService companySettingsService;
    private final PricingService pricingService;
    private final TachographService tachographService;
    private final DeliveryPhotoStorageService deliveryPhotoStorageService;
    private final Clock clock;

    @Transactional(readOnly = true)
    public Page<ShipmentResponseDto> getAllShipments(
            ShipmentStatus status,
            Priority priority,
            ShipmentType type,
            Boolean isInternational,
            Long driverId,
            Long customerId,
            String keyword,
            LocalDateTime createdFrom,
            LocalDateTime createdTo,
            Pageable pageable
    ) {
        Long companyId = currentUserService.getCurrentCompanyId();
        var spec = ShipmentSpecification.filter(
                companyId, status, priority, type, isInternational,
                driverId, customerId, keyword, createdFrom, createdTo
        );
        return shipmentRepository.findAll(spec, pageable).map(this::convertToDto);
    }

    @Transactional(readOnly = true)
    public ShipmentEstimateResponseDto estimateShipment(ShipmentEstimateRequestDto requestDto) {
        Company currentCompany = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(currentCompany);
        Priority priority = parsePriority(requestDto.getPriority());
        boolean isInternational = Boolean.TRUE.equals(requestDto.getIsInternational());

        PricingService.PricingResult result = pricingService.calculate(
                settings,
                requestDto.getLatitude(),
                requestDto.getLongitude(),
                priority,
                isInternational
        );

        return ShipmentEstimateResponseDto.builder()
                .warehouseName(settings.getWarehouseName())
                .distanceKm(result.distanceKm())
                .isInternational(isInternational)
                .priority(priority.name())
                .priorityDisplayName(priority.getDisplayName())
                .appliedTariffPerKm(result.appliedTariffPerKm())
                .freightCost(result.freightCost())
                .fuelSurcharge(result.fuelSurcharge())
                .internationalFee(result.internationalFee())
                .totalCost(result.totalCost())
                .currency(result.currency())
                .build();
    }

    @Transactional
    public ShipmentResponseDto updateShipment(Long id, ShipmentUpdateRequestDto requestDto) {
        Company currentCompany = currentUserService.getCurrentCompany();
        Long companyId = currentCompany.getId();
        Shipment shipment = getShipmentEntityById(id);

        if (shipment.getStatus() != ShipmentStatus.PENDING && shipment.getStatus() != ShipmentStatus.SCHEDULED) {
            throw new IllegalStateException("Yalnız PENDING və ya SCHEDULED statusundakı yüklər redaktə edilə bilər! Hazırkı status: "
                    + shipment.getStatus());
        }

        // Əgər sürücü artıq təyin olunubsa və çəki artıbsa, avtomobil tutumunu yenidən yoxlayırıq
        if (shipment.getDriver() != null && shipment.getDriver().getMaxCapacity() != null) {
            double oldWeight = shipment.getWeight() != null ? shipment.getWeight() : 0.0;
            double deltaWeight = requestDto.getWeight() - oldWeight;
            if (deltaWeight > 0) {
                Double currentActiveWeight = shipmentRepository.getTotalActiveWeightByDriverAndCompany(
                        shipment.getDriver().getId(), companyId, ShipmentStatus.ACTIVE
                );
                double activeWeight = currentActiveWeight != null ? currentActiveWeight : 0.0;
                if (activeWeight + deltaWeight > shipment.getDriver().getMaxCapacity()) {
                    throw new IllegalStateException("Tutum Xətası: Yeni çəki sürücünün avtomobil limitini aşır! Limit: "
                            + shipment.getDriver().getMaxCapacity() + " kq.");
                }
            }
        }

        boolean deadlineChanged = !Objects.equals(shipment.getScheduledAt(), requestDto.getScheduledAt())
                || !Objects.equals(shipment.getTimeWindowEnd(), requestDto.getTimeWindowEnd());
        validateDeliverySchedule(
                requestDto.getScheduledAt(),
                requestDto.getTimeWindowStart(),
                requestDto.getTimeWindowEnd(),
                deadlineChanged
        );

        Priority priority = parsePriority(requestDto.getPriority());
        ShipmentType shipmentType = parseType(requestDto.getType());
        boolean isInternational = requestDto.getIsInternational() != null
                ? requestDto.getIsInternational()
                : Boolean.TRUE.equals(shipment.getIsInternational());

        CompanySettings settings = companySettingsService.getEffectiveSettings(currentCompany);
        PricingService.PricingResult pricingResult = pricingService.calculate(
                settings,
                requestDto.getLatitude(),
                requestDto.getLongitude(),
                priority,
                isInternational
        );

        shipment.setOrigin(requestDto.getOrigin());
        shipment.setDestination(requestDto.getDestination());
        shipment.setWeight(requestDto.getWeight());
        shipment.setLatitude(requestDto.getLatitude());
        shipment.setLongitude(requestDto.getLongitude());
        shipment.setScheduledAt(requestDto.getScheduledAt());
        shipment.setTimeWindowStart(requestDto.getTimeWindowStart());
        shipment.setTimeWindowEnd(requestDto.getTimeWindowEnd());
        shipment.setPriority(priority);
        shipment.setType(shipmentType);
        shipment.setCustomsDeclarationNumber(requestDto.getCustomsDeclarationNumber());
        shipment.setIsInternational(isInternational);
        shipment.setDistanceKm(pricingResult.distanceKm());
        shipment.setFreightCost(pricingResult.freightCost());
        shipment.setFuelSurcharge(pricingResult.fuelSurcharge());
        shipment.setInternationalFee(pricingResult.internationalFee());
        shipment.setCurrency(pricingResult.currency());

        Shipment saved = shipmentRepository.save(shipment);

        historyRepository.save(ShipmentHistory.builder()
                .shipment(saved)
                .status(saved.getStatus())
                .description("Yük məlumatları yeniləndi (yekun qiymət: " + pricingResult.totalCost() + " " + pricingResult.currency() + ")")
                .timestamp(LocalDateTime.now(clock))
                .build());

        return convertToDto(saved);
    }

    @Transactional(readOnly = true)
    public ShipmentResponseDto getShipmentById(Long id) {
        Shipment shipment = getShipmentEntityById(id);
        assertShipmentAccess(shipment);
        return convertToDto(shipment);
    }

    @Transactional(readOnly = true)
    public Shipment getShipmentEntityById(Long id) {
        Long companyId = currentUserService.getCurrentCompanyId();
        return shipmentRepository.findByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə yük tapılmadı: " + id));
    }

    @Transactional(readOnly = true)
    public byte[] generateInvoice(Long id) {
        Long companyId = currentUserService.getCurrentCompanyId();
        Shipment shipment = shipmentRepository.findWithDetailsByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə yük tapılmadı: " + id));
        return invoiceService.generateShipmentInvoice(shipment);
    }

    @Transactional
    public void deleteShipment(long id) {
        Shipment shipment = getShipmentEntityById(id);
        if (shipment.getStatus() == ShipmentStatus.COMPLETED) {
            throw new IllegalStateException("Tamamlanmış yük silinə bilməz!");
        }
        historyRepository.deleteByShipmentId(shipment.getId());
        shipmentRepository.delete(shipment);
    }

    @Transactional(readOnly = true)
    public List<ShipmentResponseDto> getShipmentsByCustomerId(Long customerId) {
        Long companyId = currentUserService.getCurrentCompanyId();
        return shipmentRepository.findByCustomerIdAndCompanyId(customerId, companyId)
                .stream()
                .map(this::convertToDto)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public ShipmentResponseDto getShipmentByTrackingNumber(String trackingNumber) {
        Long companyId = currentUserService.getCurrentCompanyId();
        Shipment shipment = shipmentRepository.findByTrackingNumberAndCompanyId(trackingNumber, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu izləmə nömrəsi ilə yük tapılmadı: " + trackingNumber));
        assertShipmentAccess(shipment);
        return convertToDto(shipment);
    }

    @Transactional
    public ShipmentResponseDto updateShipmentStatus(Long id, String statusStr) {
        ShipmentStatus newStatus = parseStatus(statusStr);
        Shipment shipment = getShipmentEntityById(id);

        if (!shipment.getStatus().canTransitionTo(newStatus)) {
            throw new IllegalStateException("Məntiq Xətası: " + shipment.getStatus()
                    + " statusundan birbaşa " + newStatus + " statusuna keçid qadağandır!");
        }

        if (!Boolean.TRUE.equals(shipment.getIsInternational()) && newStatus.isInternationalOnly()) {
            throw new IllegalStateException("Qadağa: Daxili daşımalarda Gömrük (CUSTOMS_CLEARANCE), "
                    + "Sərhəd (AT_BORDER) və ya Tranzit (TRANSIT) statusları istifadə edilə bilməz.");
        }

        shipment.setStatus(newStatus);
        Shipment updatedShipment = shipmentRepository.save(shipment);

        historyRepository.save(ShipmentHistory.builder()
                .shipment(updatedShipment)
                .status(newStatus)
                .description("Yükün statusu yeniləndi: " + newStatus.getDisplayName())
                .timestamp(LocalDateTime.now(clock))
                .build());

        return convertToDto(updatedShipment);
    }

    @Transactional(readOnly = true)
    public List<ShipmentResponseDto> getShipmentsByStatus(String statusStr) {
        Long companyId = currentUserService.getCurrentCompanyId();
        ShipmentStatus status = parseStatus(statusStr);
        return shipmentRepository.findByStatusAndCompanyId(status, companyId)
                .stream()
                .map(this::convertToDto)
                .collect(Collectors.toList());
    }

    @Transactional(readOnly = true)
    public List<ShipmentResponseDto> getShipmentsByDestination(String destination) {
        Long companyId = currentUserService.getCurrentCompanyId();
        return shipmentRepository.findByDestinationAndCompanyId(destination, companyId)
                .stream()
                .map(this::convertToDto)
                .collect(Collectors.toList());
    }

    @Transactional
    public ShipmentResponseDto createShipment(ShipmentRequestDto requestDto) {
        Company currentCompany = currentUserService.getCurrentCompany();

        Customer customer = customerRepository.findByIdAndCompanyId(requestDto.getCustomerId(), currentCompany.getId())
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə müştəri tapılmadı: " + requestDto.getCustomerId()));

        Priority priority = parsePriority(requestDto.getPriority());
        ShipmentType shipmentType = parseType(requestDto.getType());
        validateDeliverySchedule(
                requestDto.getScheduledAt(),
                requestDto.getTimeWindowStart(),
                requestDto.getTimeWindowEnd(),
                true
        );
        String trackingNumber = resolveTrackingNumber(requestDto.getTrackingNumber(), currentCompany.getId());
        boolean isInternational = Boolean.TRUE.equals(requestDto.getIsInternational());

        CompanySettings settings = companySettingsService.getEffectiveSettings(currentCompany);
        PricingService.PricingResult pricingResult = pricingService.calculate(
                settings,
                requestDto.getLatitude(),
                requestDto.getLongitude(),
                priority,
                isInternational
        );

        Shipment shipment = new Shipment();
        shipment.setTrackingNumber(trackingNumber);
        shipment.setOrigin(requestDto.getOrigin());
        shipment.setDestination(requestDto.getDestination());
        shipment.setWeight(requestDto.getWeight());
        shipment.setCustomer(customer);
        shipment.setCompany(currentCompany);
        shipment.setStatus(ShipmentStatus.PENDING);

        shipment.setLatitude(requestDto.getLatitude());
        shipment.setLongitude(requestDto.getLongitude());
        shipment.setScheduledAt(requestDto.getScheduledAt());
        shipment.setTimeWindowStart(requestDto.getTimeWindowStart());
        shipment.setTimeWindowEnd(requestDto.getTimeWindowEnd());
        shipment.setPriority(priority);

        shipment.setDistanceKm(pricingResult.distanceKm());
        shipment.setFreightCost(pricingResult.freightCost());
        shipment.setFuelSurcharge(pricingResult.fuelSurcharge());
        shipment.setInternationalFee(pricingResult.internationalFee());
        shipment.setCurrency(pricingResult.currency());
        shipment.setType(shipmentType);
        shipment.setIsInternational(isInternational);
        shipment.setCustomsDeclarationNumber(requestDto.getCustomsDeclarationNumber());

        Shipment savedShipment = shipmentRepository.save(shipment);

        historyRepository.save(ShipmentHistory.builder()
                .shipment(savedShipment)
                .status(savedShipment.getStatus())
                .description("Yük sistemdə qeydiyyata alındı")
                .timestamp(LocalDateTime.now(clock))
                .build());

        return convertToDto(savedShipment);
    }

    @Transactional(readOnly = true)
    public Page<ShipmentResponseDto> getMyShipments(String driverEmail, ShipmentStatus status, Pageable pageable) {
        User currentUser = currentUserService.getCurrentUser();
        Long companyId = currentUserService.getCurrentCompanyId();

        Driver driver = driverRepository.findByUserIdAndCompanyId(currentUser.getId(), companyId)
                .or(() -> driverRepository.findByEmailAndCompanyId(driverEmail, companyId))
                .orElseThrow(() -> new NoSuchElementException("Bu emailə aid sürücü profili tapılmadı: " + driverEmail));

        Page<Shipment> myShipmentsPage = (status != null)
                ? shipmentRepository.findByDriverIdAndStatusAndCompanyId(driver.getId(), status, companyId, pageable)
                : shipmentRepository.findByDriverIdAndCompanyId(driver.getId(), companyId, pageable);
        return myShipmentsPage.map(this::convertToDto);
    }

    @Transactional
    public ShipmentResponseDto assignDriver(Long shipmentId, Long driverId) {
        Long companyId = currentUserService.getCurrentCompanyId();
        Shipment shipment = getShipmentEntityById(shipmentId);

        if (!shipment.getStatus().canTransitionTo(ShipmentStatus.SCHEDULED)) {
            throw new IllegalStateException("Məntiq Xətası: Hazırkı statusda (" + shipment.getStatus()
                    + ") olan kargoya sürücü təyin edilə bilməz!");
        }

        Driver driver = driverRepository.findByIdAndCompanyId(driverId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Sürücü tapılmadı: " + driverId));

        if (driver.getShiftStart() != null && driver.getShiftEnd() != null) {
            LocalTime currentTime = LocalTime.now(clock);
            if (!isWithinShift(currentTime, driver.getShiftStart(), driver.getShiftEnd())) {
                throw new IllegalStateException("İş Saatı Xətası: Sürücü hazırda növbədə deyil! "
                        + "Sürücünün iş qrafiki: " + driver.getShiftStart() + " - " + driver.getShiftEnd()
                        + " | Hazırkı saat: " + currentTime.withNano(0));
            }
        }

        if (Boolean.TRUE.equals(driver.getIsResting())) {
            throw new IllegalStateException("Taxoqraf Xətası: Bu sürücü hazırda məcburi istirahətdədir!");
        }

        if (driver.getMaxCapacity() != null && shipment.getWeight() != null) {
            Double currentActiveWeight = shipmentRepository.getTotalActiveWeightByDriverAndCompany(
                    driverId, companyId, ShipmentStatus.ACTIVE
            );
            double activeWeight = currentActiveWeight != null ? currentActiveWeight : 0.0;
            double newTotalWeight = activeWeight + shipment.getWeight();

            if (newTotalWeight > driver.getMaxCapacity()) {
                throw new IllegalStateException("Tutum Xətası: Avtomobil bu yükü götürə bilməz! "
                        + "Limit: " + driver.getMaxCapacity() + " kq, "
                        + "Hazırkı yük: " + activeWeight + " kq, "
                        + "Yeni yük: " + shipment.getWeight() + " kq.");
            }
        }

        shipment.setDriver(driver);
        shipment.setStatus(ShipmentStatus.SCHEDULED);
        Shipment savedShipment = shipmentRepository.save(shipment);

        historyRepository.save(ShipmentHistory.builder()
                .shipment(savedShipment)
                .status(ShipmentStatus.SCHEDULED)
                .description("Sürücü təyin edildi: " + driver.getFirstName() + " " + driver.getLastName())
                .timestamp(LocalDateTime.now(clock))
                .build());

        return convertToDto(savedShipment);
    }

    @Transactional
    public ShipmentResponseDto unassignDriver(Long shipmentId) {
        Shipment shipment = getShipmentEntityById(shipmentId);

        if (shipment.getStatus() != ShipmentStatus.SCHEDULED) {
            throw new IllegalStateException("Sürücü yalnız SCHEDULED (planlaşdırılmış) statusundakı yükdən ayrıla bilər! Hazırkı status: "
                    + shipment.getStatus());
        }
        if (shipment.getDriver() == null) {
            throw new IllegalStateException("Bu yükə təyin edilmiş sürücü yoxdur!");
        }

        String removedDriverName = shipment.getDriver().getFirstName() + " " + shipment.getDriver().getLastName();
        shipment.setDriver(null);
        shipment.setStatus(ShipmentStatus.PENDING);
        Shipment savedShipment = shipmentRepository.save(shipment);

        historyRepository.save(ShipmentHistory.builder()
                .shipment(savedShipment)
                .status(ShipmentStatus.PENDING)
                .description("Sürücü yükdən ayrıldı (" + removedDriverName + "), yük yenidən gözləməyə alındı.")
                .timestamp(LocalDateTime.now(clock))
                .build());

        return convertToDto(savedShipment);
    }

    @Transactional
    public ShipmentResponseDto startRoute(Long shipmentId) {
        Shipment shipment = getShipmentEntityById(shipmentId);
        assertShipmentAccess(shipment);

        if (!shipment.getStatus().canTransitionTo(ShipmentStatus.ON_ROUTE)) {
            throw new IllegalStateException("Məntiq Xətası: " + shipment.getStatus()
                    + " statusundakı kargo üçün marşrut başladıla bilməz!");
        }

        if (shipment.getDriver() == null) {
            throw new IllegalStateException("Xəta: Bu kargoya hələ sürücü təyin edilməyib, yola çıxa bilməz!");
        }

        shipment.setStatus(ShipmentStatus.ON_ROUTE);
        Shipment savedShipment = shipmentRepository.save(shipment);

        tachographService.startDrivingSessionIfNeeded(shipment.getDriver());

        historyRepository.save(ShipmentHistory.builder()
                .shipment(savedShipment)
                .status(savedShipment.getStatus())
                .description("Sürücü kargonu götürdü və müştəriyə doğru yola çıxdı.")
                .timestamp(LocalDateTime.now(clock))
                .build());

        return convertToDto(savedShipment);
    }

    @Transactional(readOnly = true)
    public List<ShipmentHistoryDto> getShipmentHistory(Long shipmentId) {
        Shipment shipment = getShipmentEntityById(shipmentId);
        assertShipmentAccess(shipment);

        return historyRepository.findByShipmentIdOrderByTimestampAsc(shipment.getId())
                .stream()
                .map(h -> ShipmentHistoryDto.builder()
                        .id(h.getId())
                        .status(h.getStatus())
                        .description(h.getDescription())
                        .timestamp(h.getTimestamp())
                        .build())
                .toList();
    }

    @Transactional
    public ShipmentResponseDto completeDelivery(Long shipmentId, CompleteDeliveryRequestDto podRequest) {
        Shipment shipment = getShipmentEntityById(shipmentId);
        assertShipmentAccess(shipment);

        if (!shipment.getStatus().canTransitionTo(ShipmentStatus.COMPLETED)) {
            throw new IllegalStateException("Məntiq Xətası: Hazırkı statusda (" + shipment.getStatus()
                    + ") olan yük tamamlana bilməz!");
        }

        LocalDateTime nowDateTime = LocalDateTime.now(clock);
        boolean late = evaluateIsLate(shipment, nowDateTime);
        shipment.setStatus(ShipmentStatus.COMPLETED);
        shipment.setPreviousStatus(null);
        shipment.setDeliveredAt(nowDateTime);
        shipment.setIsLate(late);

        if (podRequest != null) {
            if (podRequest.getReceiverName() != null && !podRequest.getReceiverName().isBlank()) {
                shipment.setReceiverName(podRequest.getReceiverName().trim());
            }
            if (podRequest.getDeliveryNote() != null && !podRequest.getDeliveryNote().isBlank()) {
                shipment.setDeliveryNote(podRequest.getDeliveryNote().trim());
            }
            if (podRequest.getDeliveryPhotoUrl() != null && !podRequest.getDeliveryPhotoUrl().isBlank()) {
                shipment.setDeliveryPhotoUrl(podRequest.getDeliveryPhotoUrl().trim());
            }
        }

        String driverInfo = (shipment.getDriver() != null)
                ? shipment.getDriver().getFirstName() + " " + shipment.getDriver().getLastName()
                + " (" + shipment.getDriver().getVehiclePlate() + ")"
                : "Bilinməyən sürücü";

        String deliveryNote;
        if (late) {
            LocalDateTime deadline = resolveDeliveryDeadline(shipment);
            deliveryNote = "DİQQƏT: Yük gecikmə ilə çatdırıldı!"
                    + (deadline != null ? " (Son vaxt: " + deadline + ")." : "");
        } else if (shipment.getScheduledAt() != null || shipment.getTimeWindowEnd() != null) {
            deliveryNote = "Yük vaxtında, gecikmə olmadan çatdırıldı.";
        } else {
            deliveryNote = "Yük təyinat nöqtəsinə çatdırıldı.";
        }

        String receiverPart = (shipment.getReceiverName() != null)
                ? " | Təhvil alan: " + shipment.getReceiverName()
                : "";

        Shipment savedShipment = shipmentRepository.save(shipment);
        tachographService.stopDrivingSessionIfNoMovingShipments(shipment.getDriver());

        historyRepository.save(ShipmentHistory.builder()
                .shipment(savedShipment)
                .status(savedShipment.getStatus())
                .description(deliveryNote + " Təhvil verən: " + driverInfo + receiverPart)
                .timestamp(nowDateTime)
                .build());

        return convertToDto(savedShipment);
    }

    @Transactional
    public ShipmentResponseDto uploadDeliveryPhoto(Long shipmentId, MultipartFile file) {
        Shipment shipment = getShipmentEntityById(shipmentId);
        assertShipmentAccess(shipment);

        if (shipment.getStatus() == ShipmentStatus.CANCELLED || shipment.getStatus() == ShipmentStatus.REJECTED) {
            throw new IllegalStateException("Ləğv edilmiş və ya rədd edilmiş yükə çatdırılma şəkli yüklənə bilməz!");
        }

        Long companyId = shipment.getCompany().getId();
        String previousPhoto = shipment.getDeliveryPhotoUrl();
        String storedPath = deliveryPhotoStorageService.store(companyId, shipment.getId(), file);

        shipment.setDeliveryPhotoUrl(storedPath);
        Shipment saved = shipmentRepository.save(shipment);

        if (previousPhoto != null && !previousPhoto.equals(storedPath)) {
            deliveryPhotoStorageService.deleteQuietly(previousPhoto);
        }

        return convertToDto(saved);
    }

    @Transactional(readOnly = true)
    public DeliveryPhotoStorageService.LoadedPhoto getDeliveryPhoto(Long shipmentId) {
        Shipment shipment = getShipmentEntityById(shipmentId);
        assertDeliveryPhotoReadAccess(shipment);
        return deliveryPhotoStorageService.load(shipment.getDeliveryPhotoUrl());
    }

    @Transactional
    public ShipmentResponseDto failDelivery(Long shipmentId, String reason) {
        if (reason == null || reason.isBlank()) {
            throw new IllegalArgumentException("Uğursuzluq səbəbi boş ola bilməz!");
        }

        Shipment shipment = getShipmentEntityById(shipmentId);
        assertShipmentAccess(shipment);

        if (!shipment.getStatus().canTransitionTo(ShipmentStatus.FAILED)) {
            throw new IllegalStateException("Məntiq Xətası: Hazırkı statusda (" + shipment.getStatus()
                    + ") olan yük uğursuz kimi işarələnə bilməz!");
        }

        shipment.setStatus(ShipmentStatus.FAILED);
        shipment.setPreviousStatus(null);

        String driverInfo = (shipment.getDriver() != null)
                ? shipment.getDriver().getFirstName() + " " + shipment.getDriver().getLastName()
                + " (" + shipment.getDriver().getVehiclePlate() + ")"
                : "Bilinməyən sürücü";

        Shipment savedShipment = shipmentRepository.save(shipment);
        tachographService.stopDrivingSessionIfNoMovingShipments(shipment.getDriver());

        historyRepository.save(ShipmentHistory.builder()
                .shipment(savedShipment)
                .status(savedShipment.getStatus())
                .description("Uğursuz çatdırılma. Səbəb: " + reason.trim() + " | Kuryer: " + driverInfo)
                .timestamp(LocalDateTime.now(clock))
                .build());

        return convertToDto(savedShipment);
    }

    private void assertShipmentAccess(Shipment shipment) {
        User currentUser = currentUserService.getCurrentUser();
        if (currentUser.getRole() == Role.ADMIN || currentUser.getRole() == Role.DISPATCHER) {
            return;
        }
        if (currentUser.getRole() == Role.DRIVER) {
            Driver driver = shipment.getDriver();
            boolean isOwner = false;
            if (driver != null) {
                if (driver.getUser() != null) {
                    isOwner = driver.getUser().getId().equals(currentUser.getId());
                } else if (driver.getEmail() != null) {
                    isOwner = driver.getEmail().equalsIgnoreCase(currentUser.getEmail());
                }
            }
            if (!isOwner) {
                throw new AccessDeniedException("Bu yük sizə təyin edilməyib!");
            }
            return;
        }
        throw new AccessDeniedException("Bu yükə giriş səlahiyyətiniz yoxdur!");
    }

    private void assertDeliveryPhotoReadAccess(Shipment shipment) {
        User currentUser = currentUserService.getCurrentUser();
        if (currentUser.getRole() == Role.ADMIN || currentUser.getRole() == Role.DISPATCHER) {
            return;
        }
        if (currentUser.getRole() == Role.DRIVER) {
            assertShipmentAccess(shipment);
            return;
        }
        if (currentUser.getRole() == Role.CUSTOMER) {
            Customer customer = shipment.getCustomer();
            boolean isOwner = customer != null
                    && customer.getUser() != null
                    && customer.getUser().getId().equals(currentUser.getId());
            if (!isOwner) {
                throw new AccessDeniedException("Bu yükün çatdırılma şəklinə baxmaq icazəniz yoxdur!");
            }
            return;
        }
        throw new AccessDeniedException("Bu yükün çatdırılma şəklinə baxmaq icazəniz yoxdur!");
    }

    public boolean evaluateIsLate(Shipment shipment, LocalDateTime deliveredAt) {
        if (shipment.getScheduledAt() == null && shipment.getTimeWindowEnd() == null) {
            return false;
        }
        LocalDateTime deadline = resolveDeliveryDeadline(shipment);
        if (deadline != null) {
            return deliveredAt.isAfter(deadline);
        }
        if (shipment.getTimeWindowEnd() != null) {
            LocalDateTime sameDayDeadline = LocalDateTime.of(deliveredAt.toLocalDate(), shipment.getTimeWindowEnd());
            return deliveredAt.isAfter(sameDayDeadline);
        }
        return false;
    }

    private LocalDateTime resolveDeliveryDeadline(Shipment shipment) {
        if (shipment.getScheduledAt() != null && shipment.getTimeWindowEnd() != null) {
            return LocalDateTime.of(shipment.getScheduledAt().toLocalDate(), shipment.getTimeWindowEnd());
        }
        if (shipment.getScheduledAt() != null) {
            return shipment.getScheduledAt();
        }
        if (shipment.getTimeWindowEnd() != null && shipment.getCreatedAt() != null) {
            return LocalDateTime.of(shipment.getCreatedAt().toLocalDate(), shipment.getTimeWindowEnd());
        }
        return null;
    }

    private void validateDeliverySchedule(
            LocalDateTime scheduledAt,
            LocalTime timeWindowStart,
            LocalTime timeWindowEnd,
            boolean checkNotInPast
    ) {
        if (timeWindowStart != null && timeWindowEnd != null && timeWindowStart.isAfter(timeWindowEnd)) {
            throw new IllegalArgumentException(
                    "Çatdırılma vaxt aralığının başlanğıcı bitiş saatından sonra ola bilməz!"
            );
        }
        if (!checkNotInPast) {
            return;
        }
        LocalDateTime now = LocalDateTime.now(clock);
        LocalDateTime effectiveDeadline = null;
        if (scheduledAt != null && timeWindowEnd != null) {
            effectiveDeadline = LocalDateTime.of(scheduledAt.toLocalDate(), timeWindowEnd);
        } else if (scheduledAt != null) {
            effectiveDeadline = scheduledAt;
        } else if (timeWindowEnd != null) {
            effectiveDeadline = LocalDateTime.of(now.toLocalDate(), timeWindowEnd);
        }

        if (effectiveDeadline != null && effectiveDeadline.isBefore(now)) {
            throw new IllegalArgumentException(
                    "Son çatdırılma tarixi və saatı keçmişdə ola bilməz! Zəhmət olmasa indiki zamandan sonrakı bir vaxt seçin."
            );
        }
    }

    public boolean isWithinShift(LocalTime currentTime, LocalTime shiftStart, LocalTime shiftEnd) {
        if (!shiftStart.isAfter(shiftEnd)) {
            return !currentTime.isBefore(shiftStart) && !currentTime.isAfter(shiftEnd);
        }
        // Gecə növbəsi (məs: 22:00 - 06:00)
        return !currentTime.isBefore(shiftStart) || !currentTime.isAfter(shiftEnd);
    }

    private Priority parsePriority(String priorityStr) {
        if (priorityStr == null || priorityStr.isBlank()) {
            return Priority.NORMAL;
        }
        try {
            return Priority.valueOf(priorityStr.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Yanlış prioritet dəyəri: '" + priorityStr
                    + "'. İcazə verilən dəyərlər: LOW, NORMAL, HIGH, URGENT");
        }
    }

    private ShipmentType parseType(String typeStr) {
        if (typeStr == null || typeStr.isBlank()) {
            return null;
        }
        try {
            return ShipmentType.valueOf(typeStr.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Yanlış sifariş növü: '" + typeStr
                    + "'. İcazə verilən dəyərlər: DELIVERY, PICKUP, TASK");
        }
    }

    private ShipmentStatus parseStatus(String statusStr) {
        if (statusStr == null || statusStr.isBlank()) {
            throw new IllegalArgumentException("Status boş ola bilməz!");
        }
        try {
            return ShipmentStatus.valueOf(statusStr.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Yanlış status dəyəri: '" + statusStr + "'");
        }
    }

    private String resolveTrackingNumber(String requestedTracking, Long companyId) {
        if (requestedTracking != null && !requestedTracking.isBlank()) {
            String trimmed = requestedTracking.trim();
            if (shipmentRepository.existsByTrackingNumberAndCompanyId(trimmed, companyId)) {
                throw new IllegalStateException("Bu izləmə nömrəsi artıq mövcuddur: " + trimmed);
            }
            return trimmed;
        }
        int year = LocalDateTime.now(clock).getYear();
        String generated;
        do {
            generated = "TRK-" + year + "-" + UUID.randomUUID().toString().replace("-", "").substring(0, 8).toUpperCase();
        } while (shipmentRepository.existsByTrackingNumberAndCompanyId(generated, companyId));
        return generated;
    }

    public ShipmentResponseDto convertToDto(Shipment shipment) {
        ShipmentResponseDto dto = new ShipmentResponseDto();
        dto.setId(shipment.getId());
        dto.setTrackingNumber(shipment.getTrackingNumber());
        dto.setOrigin(shipment.getOrigin());
        dto.setFreightCost(shipment.getFreightCost());
        dto.setCurrency(shipment.getCurrency());
        dto.setIsInternational(shipment.getIsInternational());
        dto.setFuelSurcharge(shipment.getFuelSurcharge());

        BigDecimal freight = shipment.getFreightCost() != null ? shipment.getFreightCost() : BigDecimal.ZERO;
        BigDecimal fuel = shipment.getFuelSurcharge() != null ? shipment.getFuelSurcharge() : BigDecimal.ZERO;
        BigDecimal intlFee = shipment.getInternationalFee() != null ? shipment.getInternationalFee() : BigDecimal.ZERO;
        dto.setInternationalFee(intlFee.setScale(2, RoundingMode.HALF_UP));
        dto.setTotalCost(freight.add(fuel).add(intlFee).setScale(2, RoundingMode.HALF_UP));

        dto.setDestination(shipment.getDestination());
        dto.setWeight(shipment.getWeight());

        if (shipment.getStatus() != null) {
            dto.setStatus(shipment.getStatus().name());
            dto.setStatusDisplayName(shipment.getStatus().getDisplayName());
            boolean international = Boolean.TRUE.equals(shipment.getIsInternational());
            dto.setAllowedNextStatuses(
                    shipment.getStatus().getAllowedTransitions(international)
                            .stream()
                            .map(next -> EnumMetadataResponseDto.SimpleOption.builder()
                                    .code(next.name())
                                    .displayName(next.getDisplayName())
                                    .build())
                            .toList()
            );
        }

        if (shipment.getCustomer() != null) {
            dto.setCustomerId(shipment.getCustomer().getId());
            dto.setCustomerCompanyName(shipment.getCustomer().getCompanyName());
            dto.setCustomerFullName(shipment.getCustomer().getFullName());
        }

        if (shipment.getDriver() != null) {
            DriverDto driverDto = DriverDto.builder()
                    .id(shipment.getDriver().getId())
                    .firstName(shipment.getDriver().getFirstName())
                    .lastName(shipment.getDriver().getLastName())
                    .phone(shipment.getDriver().getPhone())
                    .vehiclePlate(shipment.getDriver().getVehiclePlate())
                    .isResting(shipment.getDriver().getIsResting())
                    .userId(shipment.getDriver().getUser() != null ? shipment.getDriver().getUser().getId() : null)
                    .build();


            dto.setDriver(driverDto);
        }

        dto.setLatitude(shipment.getLatitude());
        dto.setLongitude(shipment.getLongitude());
        dto.setDistanceKm(shipment.getDistanceKm());
        dto.setScheduledAt(shipment.getScheduledAt());
        dto.setTimeWindowStart(shipment.getTimeWindowStart());
        dto.setTimeWindowEnd(shipment.getTimeWindowEnd());

        Priority effectivePriority = shipment.getPriority() != null ? shipment.getPriority() : Priority.NORMAL;
        dto.setPriority(effectivePriority.name());
        dto.setPriorityDisplayName(effectivePriority.getDisplayName());

        if (shipment.getType() != null) {
            dto.setType(shipment.getType().name());
            dto.setTypeDisplayName(shipment.getType().getDisplayName());
        }

        dto.setDeliveredAt(shipment.getDeliveredAt());
        dto.setIsLate(Boolean.TRUE.equals(shipment.getIsLate()));
        dto.setReceiverName(shipment.getReceiverName());
        dto.setDeliveryNote(shipment.getDeliveryNote());
        dto.setDeliveryPhotoUrl(shipment.getDeliveryPhotoUrl());
        dto.setCustomsDeclarationNumber(shipment.getCustomsDeclarationNumber());
        dto.setCreatedAt(shipment.getCreatedAt());
        dto.setUpdatedAt(shipment.getUpdatedAt());

        return dto;
    }
}