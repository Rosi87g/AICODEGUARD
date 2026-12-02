package com.codeguard.model;

import jakarta.persistence.*;

@Entity
@Table(name = "employees")
public class Employee {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false, unique = true)
    private String email;

    private String role;

    @Column(unique = true)
    private String employeeCode;

    private String jobTitle;

    private String employmentStatus = "ACTIVE";

    private String location;

    private String phone;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "team_id", nullable = true)
    private Team team;

    public Employee() {
    }

    public Employee(
            String name,
            String email,
            String employeeCode,
            String role,
            String jobTitle,
            String employmentStatus,
            String location,
            String phone,
            Team team) {

        this.name = name;
        this.email = email;
        this.employeeCode = employeeCode;
        this.role = role;
        this.jobTitle = jobTitle;
        this.employmentStatus = employmentStatus;
        this.location = location;
        this.phone = phone;
        this.team = team;
    }

    public Long getId() {
        return id;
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

    public String getJobTitle() {
        return jobTitle;
    }

    public String getEmploymentStatus() {
        return employmentStatus;
    }

    public String getLocation() {
        return location;
    }

    public String getPhone() {
        return phone;
    }

    public Team getTeam() {
        return team;
    }

    public void setTeam(Team team) {
        this.team = team;
    }
}