package com.codeguard.dto;

import com.codeguard.model.Ticket;
import java.time.LocalDateTime;

public class TicketResponse {
    public Long id; public String ticketNumber; public String title; public String description; public String category; public String priority; public String severity; public String expectedBehavior; public String actualBehavior; public String stepsToReproduce; public String environment; public String logs; public String status;
    public Long reporterId; public String reporterName; public String reporterEmail; public Long projectId; public String projectName; public Long teamId; public String teamName; public Long assigneeId; public String assigneeName; public Long incidentId;
    public LocalDateTime createdAt,updatedAt,assignedAt,resolvedAt,dueAt; public String resolutionMessage;
    public static TicketResponse from(Ticket t){
        TicketResponse r=new TicketResponse(); r.id=t.getId(); r.ticketNumber=t.getTicketNumber(); r.title=t.getTitle(); r.description=t.getDescription(); r.category=t.getCategory(); r.priority=t.getPriority(); r.severity=t.getSeverity(); r.expectedBehavior=t.getExpectedBehavior(); r.actualBehavior=t.getActualBehavior(); r.stepsToReproduce=t.getStepsToReproduce(); r.environment=t.getEnvironment(); r.logs=t.getLogs(); r.status=t.getStatus().name();
        r.reporterId=t.getReporter()==null?null:t.getReporter().getId(); r.reporterName=t.getReporter()==null?null:t.getReporter().getName(); r.reporterEmail=t.getReporter()==null?null:t.getReporter().getEmail();
        r.projectId=t.getProject()==null?null:t.getProject().getId(); r.projectName=t.getProject()==null?null:t.getProject().getName(); r.teamId=t.getAssignedTeam()==null?null:t.getAssignedTeam().getId(); r.teamName=t.getAssignedTeam()==null?null:t.getAssignedTeam().getName();
        r.assigneeId=t.getAssignee()==null?null:t.getAssignee().getId(); r.assigneeName=t.getAssignee()==null?null:t.getAssignee().getName(); r.incidentId=t.getIncidentId(); r.createdAt=t.getCreatedAt(); r.updatedAt=t.getUpdatedAt(); r.assignedAt=t.getAssignedAt(); r.resolvedAt=t.getResolvedAt(); r.dueAt=t.getDueAt(); r.resolutionMessage=t.getResolutionMessage(); return r;
    }
}
