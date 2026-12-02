package com.codeguard.service;

import com.codeguard.model.Employee;
import com.codeguard.model.Team;
import com.codeguard.repository.EmployeeRepository;
import com.codeguard.repository.TeamRepository;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class EmployeeService {

    private final EmployeeRepository employeeRepository;
    private final TeamRepository teamRepository;

    public EmployeeService(
            EmployeeRepository employeeRepository,
            TeamRepository teamRepository) {

        this.employeeRepository = employeeRepository;
        this.teamRepository = teamRepository;
    }

    public Employee createEmployee(
            String name,
            String email,
            String role,
            Long teamId) {
        return createEmployee(name, email, role, null, teamId);
    }

    public Employee createEmployee(
            String name,
            String email,
            String role,
            String employeeCode,
            Long teamId) {

        Team team = teamRepository.findById(teamId)
                .orElseThrow(() -> new RuntimeException(
                        "Team not found: " + teamId));

        String code = (employeeCode != null && !employeeCode.isBlank())
                ? employeeCode.trim()
                : "EMP" + String.format("%04d", employeeRepository.count() + 1000);

        Employee employee = new Employee(
                name,
                email,
                code,
                role,
                null,
                "ACTIVE",
                null,
                null,
                team);

        return employeeRepository.save(employee);
    }

    public List<Employee> getAllEmployees() {
        return employeeRepository.findAll();
    }

    public Employee getEmployee(Long id) {

        return employeeRepository.findById(id)
                .orElseThrow(() -> new RuntimeException(
                        "Employee not found: " + id));
    }

    public Employee assignTeam(
            Long employeeId,
            Long teamId) {

        Employee employee = getEmployee(employeeId);

        Team team = teamRepository.findById(teamId)
                .orElseThrow(() -> new RuntimeException(
                        "Team not found: " + teamId));

        employee.setTeam(team);

        return employeeRepository.save(employee);
    }
}