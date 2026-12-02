package com.codeguard.dto;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
public class TriageTicketRequest { @NotNull private Long projectId; @NotBlank private String priority; @NotBlank private String severity; public Long getProjectId(){return projectId;} public void setProjectId(Long v){projectId=v;} public String getPriority(){return priority;} public void setPriority(String v){priority=v;} public String getSeverity(){return severity;} public void setSeverity(String v){severity=v;} }
