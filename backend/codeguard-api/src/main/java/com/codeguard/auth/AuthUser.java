package com.codeguard.auth;

import com.codeguard.model.Employee;
import jakarta.persistence.*;

import java.time.LocalDateTime;

@Entity
@Table(name = "auth_users", uniqueConstraints = {
        @UniqueConstraint(columnNames = "email")
})
public class AuthUser {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String email;

    @Column(nullable = false)
    private String passwordHash;

    @Column(nullable = false)
    private String role;

    @Column(nullable = false)
    private boolean active = false;

    @OneToOne
    @JoinColumn(name = "employee_id", unique = true)
    private Employee employee;

    private String signupOtp;

    private LocalDateTime signupOtpExpiresAt;

    private String loginOtp;

    private LocalDateTime loginOtpExpiresAt;

    private String sessionToken;

    private LocalDateTime sessionExpiresAt;

    /*
     * Pending employee information.
     * These are filled during signup and consumed after
     * successful OTP verification.
     */
    @Column(name = "pending_name")
    private String pendingName;

    @Column(name = "pending_employee_code")
    private String pendingEmployeeCode;

    @Column(name = "pending_job_title")
    private String pendingJobTitle;

    @Column(name = "pending_location")
    private String pendingLocation;

    @Column(name = "pending_phone")
    private String pendingPhone;

    @Column(name = "pending_team_id")
    private Long pendingTeamId;

    private LocalDateTime createdAt;

    private LocalDateTime updatedAt;

    public AuthUser() {
    }

    public AuthUser(
            String email,
            String passwordHash,
            String role) {
        this.email = email;
        this.passwordHash = passwordHash;
        this.role = role;
        this.active = false;
        this.createdAt = LocalDateTime.now();
        this.updatedAt = LocalDateTime.now();
    }

    @PrePersist
    protected void onCreate() {

        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }

        if (updatedAt == null) {
            updatedAt = LocalDateTime.now();
        }
    }

    @PreUpdate
    protected void onUpdate() {

        updatedAt = LocalDateTime.now();
    }

    public Long getId() {
        return id;
    }

    public String getEmail() {
        return email;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public String getRole() {
        return role;
    }

    public boolean isActive() {
        return active;
    }

    public Employee getEmployee() {
        return employee;
    }

    public String getSignupOtp() {
        return signupOtp;
    }

    public LocalDateTime getSignupOtpExpiresAt() {
        return signupOtpExpiresAt;
    }

    public String getLoginOtp() {
        return loginOtp;
    }

    public LocalDateTime getLoginOtpExpiresAt() {
        return loginOtpExpiresAt;
    }

    public String getSessionToken() {
        return sessionToken;
    }

    public LocalDateTime getSessionExpiresAt() {
        return sessionExpiresAt;
    }

    public String getPendingName() {
        return pendingName;
    }

    public String getPendingEmployeeCode() {
        return pendingEmployeeCode;
    }

    public String getPendingJobTitle() {
        return pendingJobTitle;
    }

    public String getPendingLocation() {
        return pendingLocation;
    }

    public String getPendingPhone() {
        return pendingPhone;
    }

    public Long getPendingTeamId() {
        return pendingTeamId;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public LocalDateTime getUpdatedAt() {
        return updatedAt;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public void setPasswordHash(String passwordHash) {
        this.passwordHash = passwordHash;
    }

    public void setRole(String role) {
        this.role = role;
    }

    public void setActive(boolean active) {
        this.active = active;
    }

    public void setEmployee(Employee employee) {
        this.employee = employee;
    }

    public void setSignupOtp(String signupOtp) {
        this.signupOtp = signupOtp;
    }

    public void setSignupOtpExpiresAt(
            LocalDateTime signupOtpExpiresAt) {
        this.signupOtpExpiresAt = signupOtpExpiresAt;
    }

    public void setLoginOtp(String loginOtp) {
        this.loginOtp = loginOtp;
    }

    public void setLoginOtpExpiresAt(
            LocalDateTime loginOtpExpiresAt) {
        this.loginOtpExpiresAt = loginOtpExpiresAt;
    }

    public void setSessionToken(String sessionToken) {
        this.sessionToken = sessionToken;
    }

    public void setSessionExpiresAt(
            LocalDateTime sessionExpiresAt) {
        this.sessionExpiresAt = sessionExpiresAt;
    }

    public void setPendingName(String pendingName) {
        this.pendingName = pendingName;
    }

    public void setPendingEmployeeCode(
            String pendingEmployeeCode) {
        this.pendingEmployeeCode = pendingEmployeeCode;
    }

    public void setPendingJobTitle(
            String pendingJobTitle) {
        this.pendingJobTitle = pendingJobTitle;
    }

    public void setPendingLocation(
            String pendingLocation) {
        this.pendingLocation = pendingLocation;
    }

    public void setPendingPhone(String pendingPhone) {
        this.pendingPhone = pendingPhone;
    }

    public void setPendingTeamId(Long pendingTeamId) {
        this.pendingTeamId = pendingTeamId;
    }
}