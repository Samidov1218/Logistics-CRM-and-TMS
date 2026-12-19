package com.logistics.crm.service;

import com.logistics.crm.dto.ShipmentRequestDto;
import com.logistics.crm.dto.ShipmentResponseDto;
import com.logistics.crm.dto.quote.PipelineSummaryDto;
import com.logistics.crm.dto.quote.QuoteStageUpdateRequestDto;
import com.logistics.crm.dto.quote.SalesQuoteRequestDto;
import com.logistics.crm.dto.quote.SalesQuoteResponseDto;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.CompanySettings;
import com.logistics.crm.entity.Customer;
import com.logistics.crm.entity.SalesQuote;
import com.logistics.crm.enums.Priority;
import com.logistics.crm.enums.QuoteRottingStatus;
import com.logistics.crm.enums.QuoteStage;
import com.logistics.crm.exception.ResourceConflictException;
import com.logistics.crm.repository.CustomerRepository;
import com.logistics.crm.repository.SalesQuoteRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class SalesQuoteService {

    private static final long WARNING_MINUTES_THRESHOLD = 24L * 60L;
    private static final long ROTTING_MINUTES_THRESHOLD = 48L * 60L;

    private final SalesQuoteRepository salesQuoteRepository;
    private final CustomerRepository customerRepository;
    private final CurrentUserService currentUserService;
    private final CompanySettingsService companySettingsService;
    private final PricingService pricingService;
    private final ShipmentService shipmentService;
    private final Clock clock;

    @Transactional(readOnly = true)
    public List<SalesQuoteResponseDto> getQuotes(QuoteStage stage, String search) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        String trimmedSearch = (search != null && !search.isBlank()) ? search.trim() : null;
        LocalDateTime now = LocalDateTime.now(clock);

        return salesQuoteRepository.searchByCompanyId(company.getId(), stage, trimmedSearch)
                .stream()
                .map(q -> toDto(q, settings.getCurrency(), now))
                .toList();
    }

    @Transactional(readOnly = true)
    public SalesQuoteResponseDto getQuoteById(Long id) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        SalesQuote quote = findQuoteEntity(id, company.getId());
        return toDto(quote, settings.getCurrency(), LocalDateTime.now(clock));
    }

    @Transactional
    public SalesQuoteResponseDto createQuote(SalesQuoteRequestDto request) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        Customer customer = resolveCustomer(request.getCustomerId(), request.getProspectCompanyName(), company.getId());

        Priority priority = parsePriority(request.getPriority());
        boolean isInternational = Boolean.TRUE.equals(request.getIsInternational());
        QuoteStage stage = request.getStage() != null ? request.getStage() : QuoteStage.NEW_INQUIRY;
        int winProbability = request.getWinProbability() != null
                ? request.getWinProbability()
                : stage.getDefaultProbability();

        BigDecimal estimatedRevenue = request.getEstimatedRevenue();
        if (estimatedRevenue == null) {
            PricingService.PricingResult pricing = pricingService.calculate(
                    settings,
                    request.getOriginLatitude(),
                    request.getOriginLongitude(),
                    request.getLatitude(),
                    request.getLongitude(),
                    priority,
                    isInternational
            );
            estimatedRevenue = pricing.totalCost();
        } else {
            estimatedRevenue = estimatedRevenue.setScale(2, RoundingMode.HALF_UP);
        }
        BigDecimal estimatedCost = (request.getEstimatedCost() != null ? request.getEstimatedCost() : BigDecimal.ZERO)
                .setScale(2, RoundingMode.HALF_UP);

        LocalDateTime now = LocalDateTime.now(clock);
        String quoteNumber = generateUniqueQuoteNumber(company.getId(), now.getYear());

        SalesQuote quote = SalesQuote.builder()
                .company(company)
                .quoteNumber(quoteNumber)
                .customer(customer)
                .prospectCompanyName(trimToNull(request.getProspectCompanyName()))
                .prospectContactName(trimToNull(request.getProspectContactName()))
                .prospectPhone(trimToNull(request.getProspectPhone()))
                .prospectEmail(trimToNull(request.getProspectEmail()))
                .origin(request.getOrigin().trim())
                .destination(request.getDestination().trim())
                .originLatitude(request.getOriginLatitude())
                .originLongitude(request.getOriginLongitude())
                .latitude(request.getLatitude())
                .longitude(request.getLongitude())
                .weight(request.getWeight())
                .isInternational(isInternational)
                .priority(priority)
                .estimatedRevenue(estimatedRevenue)
                .estimatedCost(estimatedCost)
                .winProbability(winProbability)
                .stage(stage)
                .stageUpdatedAt(now)
                .expectedCloseDate(request.getExpectedCloseDate())
                .notes(trimToNull(request.getNotes()))
                .lostReason(stage == QuoteStage.LOST ? trimToNull(request.getLostReason()) : null)
                .build();

        SalesQuote saved = salesQuoteRepository.save(quote);
        return toDto(saved, settings.getCurrency(), now);
    }

    @Transactional
    public SalesQuoteResponseDto updateQuote(Long id, SalesQuoteRequestDto request) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        SalesQuote quote = findQuoteEntity(id, company.getId());

        Customer customer = resolveCustomer(request.getCustomerId(), request.getProspectCompanyName(), company.getId());
        Priority priority = parsePriority(request.getPriority());
        boolean isInternational = Boolean.TRUE.equals(request.getIsInternational());
        LocalDateTime now = LocalDateTime.now(clock);

        quote.setCustomer(customer);
        quote.setProspectCompanyName(trimToNull(request.getProspectCompanyName()));
        quote.setProspectContactName(trimToNull(request.getProspectContactName()));
        quote.setProspectPhone(trimToNull(request.getProspectPhone()));
        quote.setProspectEmail(trimToNull(request.getProspectEmail()));
        quote.setOrigin(request.getOrigin().trim());
        quote.setDestination(request.getDestination().trim());
        quote.setOriginLatitude(request.getOriginLatitude());
        quote.setOriginLongitude(request.getOriginLongitude());
        quote.setLatitude(request.getLatitude());
        quote.setLongitude(request.getLongitude());
        quote.setWeight(request.getWeight());
        quote.setIsInternational(isInternational);
        quote.setPriority(priority);
        if (request.getEstimatedRevenue() != null) {
            quote.setEstimatedRevenue(request.getEstimatedRevenue().setScale(2, RoundingMode.HALF_UP));
        }
        if (request.getEstimatedCost() != null) {
            quote.setEstimatedCost(request.getEstimatedCost().setScale(2, RoundingMode.HALF_UP));
        }
        if (request.getStage() != null && request.getStage() != quote.getStage()) {
            quote.setStage(request.getStage());
            quote.setStageUpdatedAt(now);
            quote.setWinProbability(request.getWinProbability() != null
                    ? request.getWinProbability()
                    : request.getStage().getDefaultProbability());
        } else if (request.getWinProbability() != null) {
            quote.setWinProbability(request.getWinProbability());
        }
        quote.setExpectedCloseDate(request.getExpectedCloseDate());
        quote.setNotes(trimToNull(request.getNotes()));
        if (quote.getStage() == QuoteStage.LOST) {
            quote.setLostReason(trimToNull(request.getLostReason()));
        } else {
            quote.setLostReason(null);
        }

        SalesQuote saved = salesQuoteRepository.save(quote);
        return toDto(saved, settings.getCurrency(), now);
    }

    @Transactional
    public SalesQuoteResponseDto updateStage(Long id, QuoteStageUpdateRequestDto request) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        SalesQuote quote = findQuoteEntity(id, company.getId());

        LocalDateTime now = LocalDateTime.now(clock);
        QuoteStage newStage = request.getStage();

        quote.setStage(newStage);
        quote.setStageUpdatedAt(now);
        quote.setWinProbability(request.getWinProbability() != null
                ? request.getWinProbability()
                : newStage.getDefaultProbability());

        if (newStage == QuoteStage.LOST) {
            quote.setLostReason(trimToNull(request.getLostReason()));
        } else {
            quote.setLostReason(null);
        }

        SalesQuote saved = salesQuoteRepository.save(quote);
        return toDto(saved, settings.getCurrency(), now);
    }

    @Transactional
    public void deleteQuote(Long id) {
        Long companyId = currentUserService.getCurrentCompanyId();
        SalesQuote quote = findQuoteEntity(id, companyId);
        salesQuoteRepository.delete(quote);
    }

    @Transactional(readOnly = true)
    public PipelineSummaryDto getPipelineSummary() {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = companySettingsService.getEffectiveSettings(company);
        List<SalesQuote> quotes = salesQuoteRepository.findByCompanyIdOrderByCreatedAtDesc(company.getId());
        LocalDateTime now = LocalDateTime.now(clock);

        Map<QuoteStage, List<SalesQuote>> byStage = new EnumMap<>(QuoteStage.class);
        for (QuoteStage s : QuoteStage.values()) {
            byStage.put(s, new ArrayList<>());
        }

        long activeCount = 0;
        long wonCount = 0;
        long lostCount = 0;
        long totalWarning = 0;
        long totalRotting = 0;

        BigDecimal totalPipelineValue = BigDecimal.ZERO;
        BigDecimal weightedForecast = BigDecimal.ZERO;
        BigDecimal wonRevenue = BigDecimal.ZERO;

        for (SalesQuote q : quotes) {
            QuoteStage st = q.getStage() != null ? q.getStage() : QuoteStage.NEW_INQUIRY;
            byStage.get(st).add(q);

            BigDecimal rev = toMoney(q.getEstimatedRevenue());
            BigDecimal weighted = calculateWeightedRevenue(rev, q.getWinProbability());
            weightedForecast = weightedForecast.add(weighted);

            if (st.isActive()) {
                activeCount++;
                totalPipelineValue = totalPipelineValue.add(rev);
                QuoteRottingStatus rotting = evaluateRottingStatus(q, now);
                if (rotting == QuoteRottingStatus.WARNING) totalWarning++;
                if (rotting == QuoteRottingStatus.ROTTING) totalRotting++;
            } else if (st == QuoteStage.WON) {
                wonCount++;
                wonRevenue = wonRevenue.add(rev);
            } else if (st == QuoteStage.LOST) {
                lostCount++;
            }
        }

        List<PipelineSummaryDto.StageSummaryDto> stageSummaries = new ArrayList<>();
        for (QuoteStage stage : QuoteStage.values()) {
            List<SalesQuote> stageQuotes = byStage.get(stage);
            BigDecimal stageTotal = BigDecimal.ZERO;
            BigDecimal stageWeighted = BigDecimal.ZERO;
            long stageWarn = 0;
            long stageRot = 0;

            for (SalesQuote q : stageQuotes) {
                BigDecimal rev = toMoney(q.getEstimatedRevenue());
                stageTotal = stageTotal.add(rev);
                stageWeighted = stageWeighted.add(calculateWeightedRevenue(rev, q.getWinProbability()));
                if (stage.isActive()) {
                    QuoteRottingStatus rotting = evaluateRottingStatus(q, now);
                    if (rotting == QuoteRottingStatus.WARNING) stageWarn++;
                    if (rotting == QuoteRottingStatus.ROTTING) stageRot++;
                }
            }

            stageSummaries.add(PipelineSummaryDto.StageSummaryDto.builder()
                    .stage(stage)
                    .stageDisplayName(stage.getDisplayName())
                    .count(stageQuotes.size())
                    .totalValue(stageTotal.setScale(2, RoundingMode.HALF_UP))
                    .weightedValue(stageWeighted.setScale(2, RoundingMode.HALF_UP))
                    .warningCount(stageWarn)
                    .rottingCount(stageRot)
                    .build());
        }

        return PipelineSummaryDto.builder()
                .totalQuotes(quotes.size())
                .activeQuotes(activeCount)
                .wonQuotes(wonCount)
                .lostQuotes(lostCount)
                .totalPipelineValue(totalPipelineValue.setScale(2, RoundingMode.HALF_UP))
                .weightedForecast(weightedForecast.setScale(2, RoundingMode.HALF_UP))
                .wonRevenue(wonRevenue.setScale(2, RoundingMode.HALF_UP))
                .currency(settings.getCurrency())
                .warningCount(totalWarning)
                .rottingCount(totalRotting)
                .stages(stageSummaries)
                .build();
    }

    @Transactional
    public ShipmentResponseDto convertToShipment(Long id) {
        Company company = currentUserService.getCurrentCompany();
        SalesQuote quote = findQuoteEntity(id, company.getId());

        if (quote.getConvertedShipmentId() != null) {
            throw new ResourceConflictException(
                    "Bu təklif artıq yük sifarişinə çevrilib! Yük ID: " + quote.getConvertedShipmentId()
            );
        }
        if (quote.getStage() == QuoteStage.LOST) {
            throw new IllegalStateException("İtirilmiş (LOST) təklif yük sifarişinə çevrilə bilməz!");
        }

        Customer customer = quote.getCustomer();
        if (customer == null) {
            String companyName = trimToNull(quote.getProspectCompanyName());
            if (companyName == null) {
                throw new IllegalArgumentException("Yükə çevirmək üçün müştəri və ya potensial şirkət adı qeyd olunmalıdır!");
            }
            String contactName = trimToNull(quote.getProspectContactName());
            String email = trimToNull(quote.getProspectEmail());
            if (email == null) {
                email = "prospect-" + quote.getId() + "@crm.local";
            }
            Customer newCustomer = Customer.builder()
                    .company(company)
                    .companyName(companyName)
                    .fullName(contactName != null ? contactName : companyName)
                    .phone(trimToNull(quote.getProspectPhone()))
                    .email(email)
                    .build();
            customer = customerRepository.save(newCustomer);
            quote.setCustomer(customer);
        }

        ShipmentRequestDto shipmentReq = new ShipmentRequestDto();
        shipmentReq.setTrackingNumber(null);
        shipmentReq.setCustomerId(customer.getId());
        shipmentReq.setOrigin(quote.getOrigin());
        shipmentReq.setDestination(quote.getDestination());
        shipmentReq.setOriginLatitude(quote.getOriginLatitude());
        shipmentReq.setOriginLongitude(quote.getOriginLongitude());
        shipmentReq.setLatitude(quote.getLatitude());
        shipmentReq.setLongitude(quote.getLongitude());
        shipmentReq.setWeight(quote.getWeight());
        shipmentReq.setIsInternational(Boolean.TRUE.equals(quote.getIsInternational()));
        shipmentReq.setPriority(quote.getPriority() != null ? quote.getPriority().name() : Priority.NORMAL.name());
        shipmentReq.setType("DELIVERY");

        ShipmentResponseDto createdShipment = shipmentService.createShipment(shipmentReq);

        quote.setStage(QuoteStage.WON);
        quote.setWinProbability(100);
        quote.setStageUpdatedAt(LocalDateTime.now(clock));
        quote.setLostReason(null);
        quote.setConvertedShipmentId(createdShipment.getId());
        salesQuoteRepository.save(quote);

        return createdShipment;
    }

    public QuoteRottingStatus evaluateRottingStatus(SalesQuote quote, LocalDateTime referenceTime) {
        if (quote.getStage() == null || !quote.getStage().isActive() || quote.getStageUpdatedAt() == null) {
            return QuoteRottingStatus.FRESH;
        }
        long elapsedMinutes = Math.max(0L, Duration.between(quote.getStageUpdatedAt(), referenceTime).toMinutes());
        if (elapsedMinutes > ROTTING_MINUTES_THRESHOLD) {
            return QuoteRottingStatus.ROTTING;
        }
        if (elapsedMinutes >= WARNING_MINUTES_THRESHOLD) {
            return QuoteRottingStatus.WARNING;
        }
        return QuoteRottingStatus.FRESH;
    }

    public long calculateHoursInCurrentStage(SalesQuote quote, LocalDateTime referenceTime) {
        if (quote.getStage() == null || !quote.getStage().isActive() || quote.getStageUpdatedAt() == null) {
            return 0L;
        }
        return Math.max(0L, Duration.between(quote.getStageUpdatedAt(), referenceTime).toHours());
    }

    public SalesQuoteResponseDto toDto(SalesQuote q, String currency, LocalDateTime referenceTime) {
        QuoteStage stage = q.getStage() != null ? q.getStage() : QuoteStage.NEW_INQUIRY;
        QuoteRottingStatus rotting = evaluateRottingStatus(q, referenceTime);
        long hoursInStage = calculateHoursInCurrentStage(q, referenceTime);

        BigDecimal rev = toMoney(q.getEstimatedRevenue());
        BigDecimal cost = toMoney(q.getEstimatedCost());
        BigDecimal estProfit = rev.subtract(cost).setScale(2, RoundingMode.HALF_UP);
        BigDecimal weighted = calculateWeightedRevenue(rev, q.getWinProbability());
        Priority prio = q.getPriority() != null ? q.getPriority() : Priority.NORMAL;

        return SalesQuoteResponseDto.builder()
                .id(q.getId())
                .quoteNumber(q.getQuoteNumber())
                .customerId(q.getCustomer() != null ? q.getCustomer().getId() : null)
                .customerCompanyName(q.getCustomer() != null ? q.getCustomer().getCompanyName() : null)
                .customerFullName(q.getCustomer() != null ? q.getCustomer().getFullName() : null)
                .prospectCompanyName(q.getProspectCompanyName())
                .prospectContactName(q.getProspectContactName())
                .prospectPhone(q.getProspectPhone())
                .prospectEmail(q.getProspectEmail())
                .origin(q.getOrigin())
                .destination(q.getDestination())
                .originLatitude(q.getOriginLatitude())
                .originLongitude(q.getOriginLongitude())
                .latitude(q.getLatitude())
                .longitude(q.getLongitude())
                .weight(q.getWeight())
                .isInternational(Boolean.TRUE.equals(q.getIsInternational()))
                .priority(prio.name())
                .priorityDisplayName(prio.getDisplayName())
                .estimatedRevenue(rev)
                .estimatedCost(cost)
                .estimatedProfit(estProfit)
                .weightedRevenue(weighted)
                .currency(currency)
                .winProbability(q.getWinProbability())
                .stage(stage)
                .stageDisplayName(stage.getDisplayName())
                .stageUpdatedAt(q.getStageUpdatedAt())
                .rottingStatus(rotting)
                .rottingStatusDisplayName(rotting.getDisplayName())
                .hoursInCurrentStage(hoursInStage)
                .expectedCloseDate(q.getExpectedCloseDate())
                .notes(q.getNotes())
                .lostReason(q.getLostReason())
                .convertedShipmentId(q.getConvertedShipmentId())
                .createdAt(q.getCreatedAt())
                .updatedAt(q.getUpdatedAt())
                .build();
    }

    private SalesQuote findQuoteEntity(Long id, Long companyId) {
        return salesQuoteRepository.findByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə satış təklifi tapılmadı: " + id));
    }

    private Customer resolveCustomer(Long customerId, String prospectCompanyName, Long companyId) {
        if (customerId != null) {
            return customerRepository.findByIdAndCompanyId(customerId, companyId)
                    .orElseThrow(() -> new NoSuchElementException("Bu ID ilə müştəri tapılmadı: " + customerId));
        }
        if (prospectCompanyName == null || prospectCompanyName.isBlank()) {
            throw new IllegalArgumentException(
                    "Mövcud müştəri seçilməyibsə potensial müştəri şirkət adı (prospectCompanyName) qeyd olunmalıdır!"
            );
        }
        return null;
    }

    private Priority parsePriority(String priorityStr) {
        if (priorityStr == null || priorityStr.isBlank()) {
            return Priority.NORMAL;
        }
        try {
            return Priority.valueOf(priorityStr.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Yanlış prioritet dəyəri: '" + priorityStr + "'");
        }
    }

    private String generateUniqueQuoteNumber(Long companyId, int year) {
        String candidate;
        do {
            candidate = "QT-" + year + "-" + UUID.randomUUID().toString().replace("-", "").substring(0, 6).toUpperCase();
        } while (salesQuoteRepository.existsByQuoteNumberAndCompanyId(candidate, companyId));
        return candidate;
    }

    private BigDecimal calculateWeightedRevenue(BigDecimal revenue, Integer probability) {
        int prob = probability != null ? probability : 0;
        return toMoney(revenue)
                .multiply(BigDecimal.valueOf(prob))
                .divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
    }

    private BigDecimal toMoney(BigDecimal val) {
        return (val != null ? val : BigDecimal.ZERO).setScale(2, RoundingMode.HALF_UP);
    }

    private String trimToNull(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
