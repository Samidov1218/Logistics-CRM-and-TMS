package com.logistics.crm.service;

import com.logistics.crm.entity.Company;
import com.logistics.crm.entity.User;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

@Service
public class CurrentUserService {

    public User getCurrentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof User user)) {
            throw new IllegalStateException("Aktiv istifadəçi sessiyası tapılmadı!");
        }
        return user;
    }

    public Company getCurrentCompany() {
        Company company = getCurrentUser().getCompany();
        if (company == null) {
            throw new IllegalStateException("Bu istifadəçi heç bir şirkətə bağlı deyil!");
        }
        return company;
    }

    public Long getCurrentCompanyId() {
        return getCurrentCompany().getId();
    }
}