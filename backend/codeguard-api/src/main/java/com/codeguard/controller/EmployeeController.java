package com.codeguard.controller;

import com.codeguard.dto.CreateEmployeeRequest;
import com.codeguard.dto.EmployeeResponse;
import com.codeguard.model.Employee;
import com.codeguard.service.EmployeeService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/employees")
public class EmployeeController {

        private final EmployeeService employeeService;

        public EmployeeController(
                        EmployeeService employeeService) {

                this.employeeService = employeeService;
        }

        @PostMapping
        public ResponseEntity<EmployeeResponse> createEmployee(
                        @Valid @RequestBody CreateEmployeeRequest request) {

                Employee employee = employeeService.createEmployee(
                                request.getName(),
                                request.getEmail(),
                                request.getRole(),
                                request.getEmployeeCode(),
                                request.getTeamId());

                return ResponseEntity.ok(
                                EmployeeResponse.from(employee));
        }

        @GetMapping
        public ResponseEntity<List<EmployeeResponse>> getEmployees() {

                List<EmployeeResponse> employees = employeeService.getAllEmployees()
                                .stream()
                                .map(EmployeeResponse::from)
                                .toList();

                return ResponseEntity.ok(employees);
        }

        @GetMapping("/{id}")
        public ResponseEntity<EmployeeResponse> getEmployee(
                        @PathVariable Long id) {

                return ResponseEntity.ok(
                                EmployeeResponse.from(
                                                employeeService.getEmployee(id)));
        }

        @PatchMapping("/{id}/team")
        public ResponseEntity<EmployeeResponse> assignTeam(
                        @PathVariable Long id,
                        @RequestBody Map<String, Long> body) {

                Long teamId = body.get("teamId");

                if (teamId == null) {
                        return ResponseEntity.badRequest().build();
                }

                Employee employee = employeeService.assignTeam(
                                id,
                                teamId);

                return ResponseEntity.ok(
                                EmployeeResponse.from(employee));
        }
}