package com.codeguard.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class PatchRejectionRequest {

    @NotBlank(message = "Feedback is required when rejecting a patch.")
    @Size(max = 5000, message = "Feedback must be 5000 characters or less.")
    private String feedback;

    public PatchRejectionRequest() {
    }

    public String getFeedback() {
        return feedback;
    }

    public void setFeedback(String feedback) {
        this.feedback = feedback;
    }
}
