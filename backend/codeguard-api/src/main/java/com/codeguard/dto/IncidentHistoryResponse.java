package com.codeguard.dto;

import com.codeguard.model.IncidentHistory;

import java.time.LocalDateTime;

public class IncidentHistoryResponse {

    private Long id;
    private String action;
    private String details;
    private LocalDateTime createdAt;

    public IncidentHistoryResponse() {
    }

    public IncidentHistoryResponse(
            Long id,
            String action,
            String details,
            LocalDateTime createdAt) {

        this.id = id;
        this.action = action;
        this.details = details;
        this.createdAt = createdAt;
    }

    public static IncidentHistoryResponse from(
            IncidentHistory history) {

        return new IncidentHistoryResponse(
                history.getId(),
                history.getAction(),
                history.getDetails(),
                history.getCreatedAt());
    }

    public Long getId() {
        return id;
    }

    public String getAction() {
        return action;
    }

    public String getDetails() {
        return details;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }
}