package com.codeguard.auth;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface AuthUserRepository
        extends JpaRepository<AuthUser, Long> {

    Optional<AuthUser> findByEmailIgnoreCase(String email);

    Optional<AuthUser> findBySessionToken(String sessionToken);

    Optional<AuthUser> findByEmployeeId(Long employeeId);

    boolean existsByEmailIgnoreCase(String email);
}