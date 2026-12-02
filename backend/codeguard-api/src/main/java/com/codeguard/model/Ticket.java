package com.codeguard.model;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "service_tickets")
public class Ticket {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) private Long id;
    @Column(nullable=false, unique=true) private String ticketNumber;
    @Column(nullable=false) private String title;
    @Column(nullable=false, length=10000) private String description;
    private String category;
    private String priority;
    private String severity;
    private String expectedBehavior;
    private String actualBehavior;
    @Column(length=10000) private String stepsToReproduce;
    private String environment;
    @Lob @Column(columnDefinition="TEXT") private String logs;
    @Enumerated(EnumType.STRING) @Column(nullable=false) private TicketStatus status=TicketStatus.NEW;
    @ManyToOne(fetch=FetchType.LAZY, optional=false) private Employee reporter;
    @ManyToOne(fetch=FetchType.LAZY) private Project project;
    @ManyToOne(fetch=FetchType.LAZY) private Team assignedTeam;
    @ManyToOne(fetch=FetchType.LAZY) private Employee assignee;
    private Long incidentId;
    @Column(nullable=false) private LocalDateTime createdAt;
    @Column(nullable=false) private LocalDateTime updatedAt;
    private LocalDateTime assignedAt;
    private LocalDateTime resolvedAt;
    private LocalDateTime dueAt;
    @Column(length=3000) private String resolutionMessage;

    public Ticket() {}
    public Long getId(){return id;} public String getTicketNumber(){return ticketNumber;} public void setTicketNumber(String v){ticketNumber=v;}
    public String getTitle(){return title;} public void setTitle(String v){title=v;} public String getDescription(){return description;} public void setDescription(String v){description=v;}
    public String getCategory(){return category;} public void setCategory(String v){category=v;} public String getPriority(){return priority;} public void setPriority(String v){priority=v;}
    public String getSeverity(){return severity;} public void setSeverity(String v){severity=v;} public String getExpectedBehavior(){return expectedBehavior;} public void setExpectedBehavior(String v){expectedBehavior=v;}
    public String getActualBehavior(){return actualBehavior;} public void setActualBehavior(String v){actualBehavior=v;} public String getStepsToReproduce(){return stepsToReproduce;} public void setStepsToReproduce(String v){stepsToReproduce=v;}
    public String getEnvironment(){return environment;} public void setEnvironment(String v){environment=v;} public String getLogs(){return logs;} public void setLogs(String v){logs=v;}
    public TicketStatus getStatus(){return status;} public void setStatus(TicketStatus v){status=v;} public Employee getReporter(){return reporter;} public void setReporter(Employee v){reporter=v;}
    public Project getProject(){return project;} public void setProject(Project v){project=v;} public Team getAssignedTeam(){return assignedTeam;} public void setAssignedTeam(Team v){assignedTeam=v;}
    public Employee getAssignee(){return assignee;} public void setAssignee(Employee v){assignee=v;} public Long getIncidentId(){return incidentId;} public void setIncidentId(Long v){incidentId=v;}
    public LocalDateTime getCreatedAt(){return createdAt;} public void setCreatedAt(LocalDateTime v){createdAt=v;} public LocalDateTime getUpdatedAt(){return updatedAt;} public void setUpdatedAt(LocalDateTime v){updatedAt=v;}
    public LocalDateTime getAssignedAt(){return assignedAt;} public void setAssignedAt(LocalDateTime v){assignedAt=v;} public LocalDateTime getResolvedAt(){return resolvedAt;} public void setResolvedAt(LocalDateTime v){resolvedAt=v;}
    public LocalDateTime getDueAt(){return dueAt;} public void setDueAt(LocalDateTime v){dueAt=v;} public String getResolutionMessage(){return resolutionMessage;} public void setResolutionMessage(String v){resolutionMessage=v;}
}
