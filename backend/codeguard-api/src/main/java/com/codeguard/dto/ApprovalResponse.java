package com.codeguard.dto;

public class ApprovalResponse {

    private Long incidentId;
    private String status;
    private String incidentStatus;
    private Object patch;
    private Object validation;

    public ApprovalResponse() {
    }

    public ApprovalResponse(
            Long incidentId,
            String status,
            String incidentStatus,
            Object patch,
            Object validation) {

        this.incidentId = incidentId;
        this.status = status;
        this.incidentStatus = incidentStatus;
        this.patch = patch;
        this.validation = validation;
    }

    public Long getIncidentId() {
        return incidentId;
    }

    public String getStatus() {
        return status;
    }

    public String getIncidentStatus() {
        return incidentStatus;
    }

    public Object getPatch() {
        return patch;
    }

    public Object getValidation() {
        return validation;
    }
}