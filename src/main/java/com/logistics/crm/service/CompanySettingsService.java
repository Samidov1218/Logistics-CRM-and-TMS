package com.logistics.crm.service;

import com.logistics.crm.config.AppProperties;
import com.logistics.crm.dto.company.CompanySettingsDto;
import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.CompanySettings;
import com.logistics.crm.repository.CompanySettingsRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.ZoneId;
import java.time.zone.ZoneRulesException;

@Service
@RequiredArgsConstructor
public class CompanySettingsService {

    private final CompanySettingsRepository settingsRepository;
    private final CurrentUserService currentUserService;
    private final AppProperties appProperties;
    private final CompanyLogoStorageService companyLogoStorageService;

    @Value("${app.timezone:Asia/Baku}")
    private String defaultTimezone = "Asia/Baku";

    @Transactional(readOnly = true)
    public CompanySettings getEffectiveSettings(Company company) {
        return settingsRepository.findByCompanyId(company.getId())
                .orElseGet(() -> buildDefaultSettings(company));
    }

    @Transactional(readOnly = true)
    public CompanySettingsDto getMyCompanySettings() {
        Company company = currentUserService.getCurrentCompany();
        return toDto(getEffectiveSettings(company));
    }

    @Transactional
    public CompanySettingsDto updateMyCompanySettings(CompanySettingsDto request) {
        validateTimezone(request.getTimezone());

        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = settingsRepository.findByCompanyId(company.getId())
                .orElseGet(() -> buildDefaultSettings(company));

        settings.setCompany(company);
        settings.setWarehouseName(request.getWarehouseName().trim());
        settings.setWarehouseLatitude(request.getWarehouseLatitude());
        settings.setWarehouseLongitude(request.getWarehouseLongitude());
        settings.setDomesticTariffPerKm(request.getDomesticTariffPerKm().setScale(2, RoundingMode.HALF_UP));
        settings.setInternationalTariffPerKm(request.getInternationalTariffPerKm().setScale(2, RoundingMode.HALF_UP));
        settings.setInternationalFixedFee(request.getInternationalFixedFee().setScale(2, RoundingMode.HALF_UP));
        settings.setFuelSurchargeRate(request.getFuelSurchargeRate().setScale(4, RoundingMode.HALF_UP));
        settings.setMinimumCharge(request.getMinimumCharge().setScale(2, RoundingMode.HALF_UP));
        settings.setRoadFactor(request.getRoadFactor().setScale(2, RoundingMode.HALF_UP));
        settings.setCurrency(request.getCurrency().trim().toUpperCase());
        settings.setTimezone(request.getTimezone().trim());
        settings.setCompanyPhone(trimToNull(request.getCompanyPhone()));
        settings.setCompanyEmail(trimToNull(request.getCompanyEmail()));
        settings.setCompanyWebsite(trimToNull(request.getCompanyWebsite()));
        settings.setTaxId(trimToNull(request.getTaxId()));
        settings.setInvoiceNotes(trimToNull(request.getInvoiceNotes()));
        if (request.getDefaultFreeWaitingMinutes() != null) {
            settings.setDefaultFreeWaitingMinutes(request.getDefaultFreeWaitingMinutes());
        } else if (settings.getDefaultFreeWaitingMinutes() == null) {
            settings.setDefaultFreeWaitingMinutes(120);
        }
        if (request.getDefaultDetentionRatePerHour() != null) {
            settings.setDefaultDetentionRatePerHour(request.getDefaultDetentionRatePerHour().setScale(2, RoundingMode.HALF_UP));
        } else if (settings.getDefaultDetentionRatePerHour() == null) {
            settings.setDefaultDetentionRatePerHour(new BigDecimal("25.00"));
        }

        return toDto(settingsRepository.save(settings));
    }

    @Transactional
    public CompanySettingsDto uploadLogo(MultipartFile file) {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = settingsRepository.findByCompanyId(company.getId())
                .orElseGet(() -> buildDefaultSettings(company));
        settings.setCompany(company);

        String previousLogo = settings.getLogoPath();
        String storedPath = companyLogoStorageService.store(company.getId(), file);
        settings.setLogoPath(storedPath);

        CompanySettings saved = settingsRepository.save(settings);
        if (previousLogo != null && !previousLogo.equals(storedPath)) {
            companyLogoStorageService.deleteQuietly(previousLogo);
        }
        return toDto(saved);
    }

    @Transactional
    public void deleteLogo() {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = settingsRepository.findByCompanyId(company.getId()).orElse(null);
        if (settings == null || settings.getLogoPath() == null || settings.getLogoPath().isBlank()) {
            return;
        }
        String previousLogo = settings.getLogoPath();
        settings.setLogoPath(null);
        settingsRepository.save(settings);
        companyLogoStorageService.deleteQuietly(previousLogo);
    }

    @Transactional(readOnly = true)
    public CompanyLogoStorageService.LoadedLogo getMyCompanyLogo() {
        Company company = currentUserService.getCurrentCompany();
        CompanySettings settings = getEffectiveSettings(company);
        return companyLogoStorageService.load(settings.getLogoPath());
    }

    public CompanySettings buildDefaultSettings(Company company) {
        AppProperties.Warehouse wh = appProperties.warehouse();
        AppProperties.Pricing pr = appProperties.pricing();
        String tz = (defaultTimezone != null && !defaultTimezone.isBlank()) ? defaultTimezone : "Asia/Baku";

        return CompanySettings.builder()
                .company(company)
                .warehouseName("Mərkəzi Anbar")
                .warehouseLatitude(wh.latitude())
                .warehouseLongitude(wh.longitude())
                .domesticTariffPerKm(pr.tariffPerKm().setScale(2, RoundingMode.HALF_UP))
                .internationalTariffPerKm(pr.tariffPerKm().setScale(2, RoundingMode.HALF_UP))
                .internationalFixedFee(BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP))
                .fuelSurchargeRate(pr.fuelSurchargeRate().setScale(4, RoundingMode.HALF_UP))
                .minimumCharge(pr.minimumCharge().setScale(2, RoundingMode.HALF_UP))
                .roadFactor(pr.roadFactor().setScale(2, RoundingMode.HALF_UP))
                .currency(pr.currency().toUpperCase())
                .timezone(tz)
                .defaultFreeWaitingMinutes(120)
                .defaultDetentionRatePerHour(new BigDecimal("25.00"))
                .build();
    }

    private void validateTimezone(String timezone) {
        try {
            ZoneId.of(timezone.trim());
        } catch (ZoneRulesException | IllegalArgumentException e) {
            throw new IllegalArgumentException("Yanlış saat qurşağı (timezone): '" + timezone + "'. Məsələn: Asia/Baku, Europe/Istanbul");
        }
    }

    private String trimToNull(String raw) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private CompanySettingsDto toDto(CompanySettings s) {
        return CompanySettingsDto.builder()
                .warehouseName(s.getWarehouseName())
                .warehouseLatitude(s.getWarehouseLatitude())
                .warehouseLongitude(s.getWarehouseLongitude())
                .domesticTariffPerKm(s.getDomesticTariffPerKm())
                .internationalTariffPerKm(s.getInternationalTariffPerKm())
                .internationalFixedFee(s.getInternationalFixedFee())
                .fuelSurchargeRate(s.getFuelSurchargeRate())
                .minimumCharge(s.getMinimumCharge())
                .roadFactor(s.getRoadFactor())
                .currency(s.getCurrency())
                .timezone(s.getTimezone())
                .companyPhone(s.getCompanyPhone())
                .companyEmail(s.getCompanyEmail())
                .companyWebsite(s.getCompanyWebsite())
                .taxId(s.getTaxId())
                .invoiceNotes(s.getInvoiceNotes())
                .logoPath(s.getLogoPath())
                .defaultFreeWaitingMinutes(s.getDefaultFreeWaitingMinutes() != null ? s.getDefaultFreeWaitingMinutes() : 120)
                .defaultDetentionRatePerHour(s.getDefaultDetentionRatePerHour() != null ? s.getDefaultDetentionRatePerHour() : new BigDecimal("25.00"))
                .build();
    }
}
