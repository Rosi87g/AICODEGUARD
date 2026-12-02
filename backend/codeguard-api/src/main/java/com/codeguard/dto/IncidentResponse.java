package com.codeguard.dto;

import com.codeguard.model.Incident;

import java.time.LocalDateTime;

public class IncidentResponse {

    private Long id;
    private String title;
    private String description;
    private String status;

    private String priority;
    private String severity;

    private Long projectId;
    private String projectName;

    private Long teamId;
    private String teamName;

    private Long assigneeId;
    private String assigneeName;

    private LocalDateTime createdAt;
    private LocalDateTime assignedAt;
    private LocalDateTime resolvedAt;

    public IncidentResponse() {
    }

    public IncidentResponse(
            Long id,
            String title,
            String description,
            String status,
            String priority,
            String severity,
            Long projectId,
            String projectName,
            Long teamId,
            String teamName,
            Long assigneeId,
            String assigneeName,
            LocalDateTime createdAt,
            LocalDateTime assignedAt,
            LocalDateTime resolvedAt) {

        this.id = id;
        this.title = title;
        this.description = description;
        this.status = status;
        this.priority = priority;
        this.severity = severity;
        this.projectId = projectId;
        this.projectName = projectName;
        this.teamId = teamId;
        this.teamName = teamName;
        this.assigneeId = assigneeId;
        this.assigneeName = assigneeName;
        this.createdAt = createdAt;
        this.assignedAt = assignedAt;
        this.resolvedAt = resolvedAt;
    }

    public static IncidentResponse from(Incident incident) {

        Long teamId = null;
        String teamName = null;

        if (incident.getTeam() != null) {
            teamId = incident.getTeam().getId();
            teamName = incident.getTeam().getName();
        }

        Long assigneeId = null;
        String assigneeName = null;

        if (incident.getAssignee() != null) {
            assigneeId = incident.getAssignee().getId();
            assigneeName = incident.getAssignee().getName();
        }

        return new IncidentResponse(
                incident.getId(),
                incident.getTitle(),
                incident.getDescription(),
                incident.getStatus().name(),
                incident.getPriority(),
                incident.getSeverity(),
                incident.getProject().getId(),
                incident.getProject().getName(),
                teamId,
                teamName,
                assigneeId,
                assigneeName,
                incident.getCreatedAt(),
                incident.getAssignedAt(),
                incident.getResolvedAt());
    }

    public Long getId() {
        return id;
    }

    public String getTitle() {
        return title;
    }

    public String getDescription() {
        return description;
    }

    public String getStatus() {
        return status;
    }

    public String getPriority() {
        return priority;
    }

    public String getSeverity() {
        return severity;
    }

    public Long getProjectId() {
        return projectId;
    }

    public String getProjectName() {
        return projectName;
    }

    public Long getTeamId() {
        return teamId;
    }

    public String getTeamName() {
        return teamName;
    }

    public Long getAssigneeId() {
        return assigneeId;
    }

    public String getAssigneeName() {
        return assigneeName;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public LocalDateTime getAssignedAt() {
        return assignedAt;
    }

    public LocalDateTime getResolvedAt() {
        return resolvedAt;
    }
}