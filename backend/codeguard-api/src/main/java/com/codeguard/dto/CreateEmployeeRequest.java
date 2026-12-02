package com.codeguard.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public class CreateEmployeeRequest {

    @NotBlank
    private String name;

    @NotBlank
    @Email
    private String email;

    private String role;

    private String employeeCode;

    @NotNull
    private Long teamId;

    public CreateEmployeeRequest() {
    }

    public String getName() {
        return name;
    }

    public String getEmail() {
        return email;
    }

    public String getRole() {
        return role;
    }

    public String getEmployeeCode() {
        return employeeCode;
    }

    public Long getTeamId() {
        return teamId;
    }

    public void setName(String name) {
        this.name = name;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public void setRole(String role) {
        this.role = role;
    }

    public void setEmployeeCode(String employeeCode) {
        this.employeeCode = employeeCode;
    }

    public void setTeamId(Long teamId) {
        this.teamId = teamId;
    }
}