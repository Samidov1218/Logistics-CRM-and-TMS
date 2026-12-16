package com.logistics.crm.repository;

import com.logistics.crm.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByEmail(String email);
    Optional<User> findByEmailAndCompanyId(String email, Long companyId);
    List<User> findByCompanyId(Long companyId);
    Optional<User> findByIdAndCompanyId(Long id, Long companyId);
}