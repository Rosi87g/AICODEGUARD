package com.codeguard.auth;

import com.codeguard.model.Employee;
import com.codeguard.repository.EmployeeRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.UUID;

@Service
public class AuthService {
    private final AuthUserRepository users;
    private final EmployeeRepository employees;
    private final EmailService emailService;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    private final SecureRandom random = new SecureRandom();

    public AuthService(AuthUserRepository users, EmployeeRepository employees, EmailService emailService) {
        this.users = users;
        this.employees = employees;
        this.emailService = emailService;
    }

    public AuthResponse signup(SignupRequest req) {
        String email = req.email().trim().toLowerCase();
        String employeeCode = req.employeeId().trim();
        String role = normalizeRole(req.role());

        AuthUser existing = users.findByEmailIgnoreCase(email).orElse(null);
        if (existing != null && existing.isActive()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account already exists for this email.");
        }

        AuthUser user = existing == null ? new AuthUser() : existing;
        user.setEmail(email);
        user.setPasswordHash(encoder.encode(req.password()));
        user.setRole(role);
        user.setActive(false);
        user.setPendingName(req.name().trim());
        user.setPendingEmployeeCode(employeeCode);
        user.setPendingTeamId(null);
        users.save(user);

        sendOtp(email, "SIGNUP");
        return new AuthResponse(true, "Verification OTP sent to " + email);
    }

    public AuthResponse verifySignupOtp(VerifyOtpRequest req) {
        String email = normalizeEmail(req.email());
        AuthUser user = users.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Signup account not found."));
        validateOtp(user, req.otp(), true);

        user.setActive(true);
        Employee employee = employees.findByEmail(email).orElse(null);
        if (employee == null) {
            employee = new Employee(user.getPendingName(), email, user.getPendingEmployeeCode(),
                    user.getRole(), null, "ACTIVE", null, null, null);
            employees.save(employee);
        }
        user.setEmployee(employee);
        user.setSignupOtp(null);
        user.setSignupOtpExpiresAt(null);
        users.save(user);

        return successUserResponse("Email verified. Account activated. You can now login.", user, null);
    }

    public AuthResponse resendSignupOtp(String email) {
        AuthUser user = users.findByEmailIgnoreCase(normalizeEmail(email))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Signup account not found."));
        if (user.isActive()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This account is already active. Please login.");
        }
        sendOtp(user.getEmail(), "SIGNUP");
        return new AuthResponse(true, "A new signup OTP was sent.");
    }

    public AuthResponse login(LoginRequest req) {
        String email = normalizeEmail(req.email());
        AuthUser user = users.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password."));
        if (!user.isActive()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Please verify your email before logging in.");
        }
        if (!encoder.matches(req.password(), user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid email or password.");
        }
        sendOtp(email, "LOGIN");
        return new AuthResponse(true, "Login OTP sent to " + email);
    }

    public AuthResponse verifyLoginOtp(VerifyOtpRequest req) {
        String email = normalizeEmail(req.email());
        AuthUser user = users.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found."));
        if (!user.isActive()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Account is not active.");
        }
        validateOtp(user, req.otp(), false);

        String token = UUID.randomUUID() + UUID.randomUUID().toString();
        user.setLoginOtp(null);
        user.setLoginOtpExpiresAt(null);
        user.setSessionToken(token);
        user.setSessionExpiresAt(LocalDateTime.now().plusDays(7));
        users.save(user);

        return successUserResponse("Login successful.", user, token);
    }

    public AuthResponse logout(String token) {
        AuthUser user = findByToken(token);
        user.setSessionToken(null);
        user.setSessionExpiresAt(null);
        users.save(user);
        return new AuthResponse(true, "Logged out.");
    }

    public AuthUser authenticate(String token) {
        if (token == null || token.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required.");
        }
        AuthUser user = findByToken(token);
        if (user.getSessionExpiresAt() == null || user.getSessionExpiresAt().isBefore(LocalDateTime.now())) {
            user.setSessionToken(null);
            user.setSessionExpiresAt(null);
            users.save(user);
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Session expired. Please login again.");
        }
        return user;
    }

    private AuthUser findByToken(String token) {
        return users.findBySessionToken(token)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid session."));
    }

    private AuthResponse successUserResponse(String message, AuthUser user, String token) {
        Employee employee = user.getEmployee();
        return new AuthResponse(true, message, token, user.getEmail(), user.getRole(),
                employee == null ? null : employee.getId(),
                employee == null ? null : employee.getEmployeeCode(),
                employee == null ? null : employee.getName());
    }

    private void sendOtp(String email, String purpose) {
        String otp = String.format("%06d", random.nextInt(1_000_000));
        AuthUser user = users.findByEmailIgnoreCase(email).orElseThrow();
        LocalDateTime expiry = LocalDateTime.now().plusMinutes(10);
        if ("SIGNUP".equalsIgnoreCase(purpose)) {
            user.setSignupOtp(otp);
            user.setSignupOtpExpiresAt(expiry);
        } else {
            user.setLoginOtp(otp);
            user.setLoginOtpExpiresAt(expiry);
        }
        users.save(user);
        emailService.sendOtp(email, otp, purpose);
    }

    private void validateOtp(AuthUser user, String otp, boolean signup) {
        String expected = signup ? user.getSignupOtp() : user.getLoginOtp();
        LocalDateTime expires = signup ? user.getSignupOtpExpiresAt() : user.getLoginOtpExpiresAt();
        if (expected == null || expires == null || expires.isBefore(LocalDateTime.now()) || !expected.equals(otp)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid or expired OTP.");
        }
    }

    private String normalizeEmail(String email) { return email.trim().toLowerCase(); }

    private String normalizeRole(String role) {
        String normalized = role == null ? "" : role.trim().toUpperCase();
        if (!normalized.equals("HR") && !normalized.equals("DEVELOPER") && !normalized.equals("REPORTER")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Role must be HR, DEVELOPER or REPORTER.");
        }
        return normalized;
    }
}
