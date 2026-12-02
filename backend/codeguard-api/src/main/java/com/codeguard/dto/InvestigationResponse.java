package com.codeguard.dto;

import com.codeguard.model.IncidentStatus;

public class InvestigationResponse {

    private Long incidentId;
    private String status;
    private Object investigation;

    public InvestigationResponse() {
    }

    public InvestigationResponse(
            Long incidentId,
            String status,
            Object investigation) {

        this.incidentId = incidentId;
        this.status = status;
        this.investigation = investigation;
    }

    public Long getIncidentId() {
        return incidentId;
    }

    public String getStatus() {
        return status;
    }

    public Object getInvestigation() {
        return investigation;
    }
}