package com.logistics.crm.service;

import com.logistics.crm.dto.company.CompanyResponseDto;
import com.logistics.crm.dto.company.CompanyUpdateRequestDto;
import com.logistics.crm.entity.Company;
import com.logistics.crm.repository.CompanyRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.NoSuchElementException;

@Service
@RequiredArgsConstructor
public class CompanyService {

    private final CompanyRepository companyRepository;
    private final CurrentUserService currentUserService;

    @Transactional(readOnly = true)
    public CompanyResponseDto getMyCompany() {
        Company company = companyRepository.findById(currentUserService.getCurrentCompanyId())
                .orElseThrow(() -> new NoSuchElementException("Şirkət tapılmadı"));
        return toDto(company);
    }

    @Transactional
    public CompanyResponseDto updateMyCompany(CompanyUpdateRequestDto request) {
        Long companyId = currentUserService.getCurrentCompanyId();
        Company company = companyRepository.findById(companyId)
                .orElseThrow(() -> new NoSuchElementException("Şirkət tapılmadı"));

        if (companyRepository.existsByNameAndIdNot(request.getName().trim(), companyId)) {
            throw new IllegalStateException("Bu adda başqa şirkət artıq mövcuddur: " + request.getName());
        }

        company.setName(request.getName().trim());
        company.setAddress(request.getAddress());
        company.setContactEmail(request.getContactEmail());
        company.setContactPhone(request.getContactPhone());

        return toDto(companyRepository.save(company));
    }

    private CompanyResponseDto toDto(Company company) {
        return CompanyResponseDto.builder()
                .id(company.getId())
                .name(company.getName())
                .taxNumber(company.getTaxNumber())
                .address(company.getAddress())
                .contactEmail(company.getContactEmail())
                .contactPhone(company.getContactPhone())
                .isActive(company.isActive())
                .createdAt(company.getCreatedAt())
                .build();
    }
}
