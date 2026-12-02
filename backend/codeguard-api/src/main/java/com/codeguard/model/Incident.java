package com.codeguard.model;

import jakarta.persistence.*;

import java.time.LocalDateTime;

@Entity
@Table(name = "incidents")
public class Incident {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String title;

    @Column(length = 5000, nullable = false)
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private IncidentStatus status;

    private String priority;

    private String severity;

    /** Incoming software ticket that originated this AI incident. */
    private Long ticketId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "project_id", nullable = false)
    private Project project;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "team_id")
    private Team team;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "assignee_id")
    private Employee assignee;

    private LocalDateTime createdAt;

    private LocalDateTime assignedAt;

    private LocalDateTime resolvedAt;

    @Lob
    @Column(columnDefinition = "TEXT")
    private String investigationData;

    @Lob
    @Column(columnDefinition = "TEXT")
    private String approvalData;

    public Incident() {
    }

    public Incident(
            String title,
            String description,
            Project project,
            Team team,
            Employee assignee,
            String priority,
            String severity) {

        this.title = title;
        this.description = description;
        this.project = project;
        this.team = team;
        this.assignee = assignee;
        this.priority = priority;
        this.severity = severity;
        this.status = IncidentStatus.CREATED;
        this.createdAt = LocalDateTime.now();

        if (assignee != null) {
            this.assignedAt = LocalDateTime.now();
            this.status = IncidentStatus.ASSIGNED;
        }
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

    public IncidentStatus getStatus() {
        return status;
    }

    public String getPriority() {
        return priority;
    }

    public String getSeverity() {
        return severity;
    }

    public Long getTicketId() {
        return ticketId;
    }

    public void setTicketId(Long ticketId) {
        this.ticketId = ticketId;
    }

    public Project getProject() {
        return project;
    }

    public Team getTeam() {
        return team;
    }

    public Employee getAssignee() {
        return assignee;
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

    public String getInvestigationData() {
        return investigationData;
    }

    public void setInvestigationData(String investigationData) {
        this.investigationData = investigationData;
    }

    public String getApprovalData() {
        return approvalData;
    }

    public void setApprovalData(String approvalData) {
        this.approvalData = approvalData;
    }

    public void setStatus(IncidentStatus status) {
        this.status = status;

        if (status == IncidentStatus.RESOLVED) {
            this.resolvedAt = LocalDateTime.now();
        }
    }

    public void setProject(Project project) {
        this.project = project;
    }

    public void setTeam(Team team) {
        this.team = team;
    }

    public void setAssignee(Employee assignee) {
        this.assignee = assignee;

        if (assignee != null && this.assignedAt == null) {
            this.assignedAt = LocalDateTime.now();
        }
    }

    public void setPriority(String priority) {
        this.priority = priority;
    }

    public void setSeverity(String severity) {
        this.severity = severity;
    }
}