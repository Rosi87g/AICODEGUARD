package com.codeguard.dto;

import com.codeguard.model.Employee;

public class EmployeeResponse {

    private Long id;
    private String name;
    private String email;
    private String employeeCode;
    private String role;
    private String jobTitle;
    private String employmentStatus;
    private String location;
    private String phone;
    private Long teamId;
    private String teamName;

    public EmployeeResponse() {}

    public EmployeeResponse(Long id, String name, String email, String employeeCode,
                            String role, String jobTitle, String employmentStatus,
                            String location, String phone, Long teamId, String teamName) {
        this.id = id;
        this.name = name;
        this.email = email;
        this.employeeCode = employeeCode;
        this.role = role;
        this.jobTitle = jobTitle;
        this.employmentStatus = employmentStatus;
        this.location = location;
        this.phone = phone;
        this.teamId = teamId;
        this.teamName = teamName;
    }

    public static EmployeeResponse from(Employee employee) {
        return new EmployeeResponse(
                employee.getId(),
                employee.getName(),
                employee.getEmail(),
                employee.getEmployeeCode(),
                employee.getRole(),
                employee.getJobTitle(),
                employee.getEmploymentStatus(),
                employee.getLocation(),
                employee.getPhone(),
                employee.getTeam() == null ? null : employee.getTeam().getId(),
                employee.getTeam() == null ? null : employee.getTeam().getName()
        );
    }

    public Long getId() { return id; }
    public String getName() { return name; }
    public String getEmail() { return email; }
    public String getEmployeeCode() { return employeeCode; }
    public String getRole() { return role; }
    public String getJobTitle() { return jobTitle; }
    public String getEmploymentStatus() { return employmentStatus; }
    public String getLocation() { return location; }
    public String getPhone() { return phone; }
    public Long getTeamId() { return teamId; }
    public String getTeamName() { return teamName; }
}
