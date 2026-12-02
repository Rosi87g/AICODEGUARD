package com.codeguard.service;

import com.codeguard.model.Employee;
import com.codeguard.model.Incident;
import com.codeguard.model.IncidentStatus;
import com.codeguard.model.Project;
import com.codeguard.model.Team;
import com.codeguard.repository.EmployeeRepository;
import com.codeguard.repository.IncidentRepository;
import com.codeguard.repository.ProjectRepository;
import com.codeguard.repository.TeamRepository;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class IncidentService {

    private final IncidentRepository incidentRepository;
    private final ProjectRepository projectRepository;
    private final TeamRepository teamRepository;
    private final EmployeeRepository employeeRepository;

    public IncidentService(
            IncidentRepository incidentRepository,
            ProjectRepository projectRepository,
            TeamRepository teamRepository,
            EmployeeRepository employeeRepository) {

        this.incidentRepository = incidentRepository;
        this.projectRepository = projectRepository;
        this.teamRepository = teamRepository;
        this.employeeRepository = employeeRepository;
    }

    public Incident createIncident(
            String title,
            String description,
            Long projectId,
            Long teamId,
            Long assigneeId,
            String priority,
            String severity) {

        Project project = projectRepository.findById(projectId)
                .orElseThrow(() -> new RuntimeException(
                        "Project not found: " + projectId));

        Team team = null;

        if (teamId != null) {
            team = teamRepository.findById(teamId)
                    .orElseThrow(() -> new RuntimeException(
                            "Team not found: " + teamId));
        }

        Employee assignee = null;

        if (assigneeId != null) {
            assignee = employeeRepository.findById(assigneeId)
                    .orElseThrow(() -> new RuntimeException(
                            "Employee not found: " + assigneeId));
        }

        Incident incident = new Incident(
                title,
                description,
                project,
                team,
                assignee,
                priority,
                severity);

        return incidentRepository.save(incident);
    }

    public List<Incident> getAllIncidents() {
        return incidentRepository.findAll();
    }

    public Incident getIncident(Long id) {
        return incidentRepository.findById(id)
                .orElseThrow(() -> new RuntimeException(
                        "Incident not found: " + id));
    }

    public Incident updateIncident(Incident incident) {
        return incidentRepository.save(incident);
    }

    public Incident saveInvestigationData(Long id, String data) {
        Incident incident = getIncident(id);
        incident.setInvestigationData(data);
        incident.setApprovalData(null);
        return incidentRepository.save(incident);
    }

    public Incident saveApprovalData(Long id, String data) {
        Incident incident = getIncident(id);
        incident.setApprovalData(data);
        return incidentRepository.save(incident);
    }

    public Incident updateStatus(
            Long id,
            IncidentStatus status) {

        Incident incident = getIncident(id);
        incident.setStatus(status);

        return incidentRepository.save(incident);
    }
}