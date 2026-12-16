package com.logistics.crm.service;

import com.logistics.crm.dto.CustomerRequestDto;
import com.logistics.crm.dto.CustomerResponseDto;
import com.logistics.crm.dto.portal.CreateCustomerPortalAccountRequest;
import com.logistics.crm.entity.Customer;
import com.logistics.crm.entity.User;
import com.logistics.crm.enums.Role;
import com.logistics.crm.repository.CustomerRepository;
import com.logistics.crm.repository.RefreshTokenRepository;
import com.logistics.crm.repository.ShipmentRepository;
import com.logistics.crm.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.NoSuchElementException;

@Service
@RequiredArgsConstructor
public class CustomerService {

    private final CustomerRepository customerRepository;
    private final ShipmentRepository shipmentRepository;
    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final CurrentUserService currentUserService;

    @Transactional(readOnly = true)
    public Page<CustomerResponseDto> getAllCustomers(String search, Pageable pageable) {
        Long companyId = currentUserService.getCurrentCompanyId();
        Page<Customer> page = (search != null && !search.isBlank())
                ? customerRepository.searchByCompanyId(companyId, search.trim(), pageable)
                : customerRepository.findByCompanyId(companyId, pageable);
        return page.map(this::convertToDto);
    }

    @Transactional
    public CustomerResponseDto createCustomer(CustomerRequestDto request) {
        Customer customer = new Customer();
        customer.setCompanyName(request.getCompanyName());
        customer.setFullName(request.getFullName());
        customer.setPhone(request.getPhone());
        customer.setEmail(request.getEmail());
        customer.setAddress(request.getAddress());
        customer.setCompany(currentUserService.getCurrentCompany());
        return convertToDto(customerRepository.save(customer));
    }

    @Transactional
    public CustomerResponseDto updateCustomer(Long id, CustomerRequestDto request) {
        Customer customer = customerRepository.findByIdAndCompanyId(id, currentUserService.getCurrentCompanyId())
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə müştəri tapılmadı: " + id));

        customer.setCompanyName(request.getCompanyName());
        customer.setFullName(request.getFullName());
        customer.setPhone(request.getPhone());
        customer.setEmail(request.getEmail());
        customer.setAddress(request.getAddress());
        return convertToDto(customerRepository.save(customer));
    }

    @Transactional
    public CustomerResponseDto createPortalAccount(Long customerId, CreateCustomerPortalAccountRequest request) {
        Long companyId = currentUserService.getCurrentCompanyId();
        Customer customer = customerRepository.findByIdAndCompanyId(customerId, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə müştəri tapılmadı: " + customerId));

        if (customer.getUser() != null) {
            throw new IllegalStateException("Bu müştəri üçün artıq portal hesabı mövcuddur!");
        }

        String loginEmail = (request.getEmail() != null && !request.getEmail().isBlank())
                ? request.getEmail().trim()
                : customer.getEmail();

        if (userRepository.findByEmail(loginEmail).isPresent()) {
            throw new IllegalStateException("Bu email artıq sistemdə qeydiyyatdan keçib: " + loginEmail);
        }

        User portalUser = User.builder()
                .email(loginEmail)
                .password(passwordEncoder.encode(request.getPassword()))
                .role(Role.CUSTOMER)
                .company(currentUserService.getCurrentCompany())
                .build();
        User savedUser = userRepository.save(portalUser);

        customer.setUser(savedUser);
        return convertToDto(customerRepository.save(customer));
    }

    @Transactional(readOnly = true)
    public CustomerResponseDto getCustomerById(Long id) {
        Customer customer = customerRepository.findByIdAndCompanyId(id, currentUserService.getCurrentCompanyId())
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə müştəri tapılmadı: " + id));
        return convertToDto(customer);
    }

    @Transactional
    public void deleteCustomer(Long id) {
        Long companyId = currentUserService.getCurrentCompanyId();
        Customer customer = customerRepository.findByIdAndCompanyId(id, companyId)
                .orElseThrow(() -> new NoSuchElementException("Bu ID ilə müştəri tapılmadı: " + id));

        if (shipmentRepository.existsByCustomerIdAndCompanyId(id, companyId)) {
            throw new IllegalStateException("Bu müştəriyə bağlı yüklər mövcuddur, silinə bilməz!");
        }

        User portalUser = customer.getUser();
        customerRepository.delete(customer);

        if (portalUser != null) {
            refreshTokenRepository.deleteByUserId(portalUser.getId());
            userRepository.delete(portalUser);
        }
    }

    private CustomerResponseDto convertToDto(Customer customer) {
        return CustomerResponseDto.builder()
                .id(customer.getId())
                .companyName(customer.getCompanyName())
                .fullName(customer.getFullName())
                .phone(customer.getPhone())
                .email(customer.getEmail())
                .address(customer.getAddress())
                .portalUserId(customer.getUser() != null ? customer.getUser().getId() : null)
                .build();
    }
}