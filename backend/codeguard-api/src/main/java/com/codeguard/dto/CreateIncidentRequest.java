package com.codeguard.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

public class CreateIncidentRequest {

    @NotBlank
    private String title;

    @NotBlank
    private String description;

    @NotNull
    private Long projectId;

    private Long teamId;

    private Long assigneeId;

    private String priority;

    private String severity;

    public CreateIncidentRequest() {
    }

    public String getTitle() {
        return title;
    }

    public String getDescription() {
        return description;
    }

    public Long getProjectId() {
        return projectId;
    }

    public Long getTeamId() {
        return teamId;
    }

    public Long getAssigneeId() {
        return assigneeId;
    }

    public String getPriority() {
        return priority;
    }

    public String getSeverity() {
        return severity;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public void setProjectId(Long projectId) {
        this.projectId = projectId;
    }

    public void setTeamId(Long teamId) {
        this.teamId = teamId;
    }

    public void setAssigneeId(Long assigneeId) {
        this.assigneeId = assigneeId;
    }

    public void setPriority(String priority) {
        this.priority = priority;
    }

    public void setSeverity(String severity) {
        this.severity = severity;
    }
}