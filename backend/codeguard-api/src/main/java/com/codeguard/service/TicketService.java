package com.codeguard.service;

import com.codeguard.auth.AuthUser; import com.codeguard.dto.*; import com.codeguard.model.*; import com.codeguard.repository.*; import org.springframework.stereotype.Service; import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDateTime; import java.util.List;

@Service
public class TicketService {
 private final TicketRepository tickets; private final EmployeeRepository employees; private final TeamRepository teams; private final ProjectRepository projects; private final IncidentService incidents;
 public TicketService(TicketRepository tickets,EmployeeRepository employees,TeamRepository teams,ProjectRepository projects,IncidentService incidents){this.tickets=tickets;this.employees=employees;this.teams=teams;this.projects=projects;this.incidents=incidents;}
 @Transactional public TicketResponse create(CreateTicketRequest req, AuthUser user){
  Employee reporter;
  if(user != null && user.getEmployee() != null){
      reporter = user.getEmployee();
  } else {
      String email = (req.getReporterEmail() != null && !req.getReporterEmail().isBlank())
              ? req.getReporterEmail().trim().toLowerCase()
              : "customer@client.com";
      String name = (req.getReporterName() != null && !req.getReporterName().isBlank())
              ? req.getReporterName().trim()
              : "Customer / QA Reporter";
      reporter = employees.findByEmail(email).orElseGet(() -> {
          Employee e = new Employee(name, email, "CUST-" + String.format("%04d", employees.count() + 1),
                  "CUSTOMER", null, "ACTIVE", null, null, null);
          return employees.save(e);
      });
  }
  Project project = null;
  if (req.getProjectId() != null) {
      project = projects.findById(req.getProjectId()).orElse(null);
  }
  if (project == null) {
      String pName = (req.getProjectName() != null && !req.getProjectName().isBlank())
              ? req.getProjectName().trim()
              : "OrderOps";
      project = projects.findByNameIgnoreCase(pName).orElseGet(() -> {
          Project np = new Project(pName, "", "Auto-Detected");
          return projects.save(np);
      });
  }
  LocalDateTime now=LocalDateTime.now(); Ticket t=new Ticket(); t.setTicketNumber(nextTicketNumber()); t.setTitle(req.getTitle()); t.setDescription(req.getDescription()); t.setCategory(req.getCategory()); t.setProject(project); t.setExpectedBehavior(req.getExpectedBehavior()); t.setActualBehavior(req.getActualBehavior()); t.setStepsToReproduce(req.getStepsToReproduce()); t.setEnvironment(req.getEnvironment()); t.setLogs(req.getLogs()); t.setReporter(reporter); t.setStatus(TicketStatus.NEW); t.setCreatedAt(now); t.setUpdatedAt(now); return TicketResponse.from(tickets.save(t));
 }
 @Transactional(readOnly=true) public TicketResponse findByTicketNumber(String ticketNumber){
     Ticket t = tickets.findByTicketNumberIgnoreCase(ticketNumber.trim())
             .orElseThrow(() -> new IllegalArgumentException("Ticket not found: " + ticketNumber));
     return TicketResponse.from(t);
 }
 @Transactional(readOnly=true) public List<TicketResponse> findByReporterEmail(String email){
     return tickets.findByReporterEmailIgnoreCaseOrderByCreatedAtDesc(email.trim().toLowerCase())
             .stream().map(TicketResponse::from).toList();
 }
 @Transactional(readOnly=true) public List<TicketResponse> list(String status,String priority){List<Ticket> r;if(status!=null&&!status.isBlank())r=tickets.findByStatusOrderByCreatedAtDesc(TicketStatus.valueOf(status));else if(priority!=null&&!priority.isBlank())r=tickets.findByPriorityOrderByCreatedAtDesc(priority);else r=tickets.findAllByOrderByCreatedAtDesc();return r.stream().map(TicketResponse::from).toList();}
 @Transactional(readOnly=true) public List<TicketResponse> myTickets(AuthUser user){Long id=user.getEmployee().getId();return tickets.findByAssigneeIdOrderByCreatedAtDesc(id).stream().map(TicketResponse::from).toList();}
 @Transactional(readOnly=true) public List<TicketResponse> mySubmittedTickets(AuthUser user){Long id=user.getEmployee().getId();return tickets.findByReporterIdOrderByCreatedAtDesc(id).stream().map(TicketResponse::from).toList();}
 @Transactional(readOnly=true) public TicketResponse get(Long id){return TicketResponse.from(entity(id));}
 @Transactional public TicketResponse triage(Long id,TriageTicketRequest req){Ticket t=entity(id);Project p=projects.findById(req.getProjectId()).orElseThrow(()->new IllegalArgumentException("Project not found: "+req.getProjectId()));t.setProject(p);t.setPriority(req.getPriority().toUpperCase());t.setSeverity(req.getSeverity().toUpperCase());t.setStatus(TicketStatus.TRIAGED);t.setUpdatedAt(LocalDateTime.now());return TicketResponse.from(tickets.save(t));}
 @Transactional public TicketResponse assign(Long id,AssignTicketRequest req){Ticket t=entity(id);if(req.getTeamId()!=null){Team team=teams.findById(req.getTeamId()).orElseThrow(()->new IllegalArgumentException("Team not found: "+req.getTeamId()));t.setAssignedTeam(team);}if(req.getEmployeeId()!=null){Employee e=employees.findById(req.getEmployeeId()).orElseThrow(()->new IllegalArgumentException("Employee not found: "+req.getEmployeeId()));if(e.getTeam()!=null){t.setAssignedTeam(e.getTeam());}t.setAssignee(e);}t.setStatus(TicketStatus.ASSIGNED);t.setAssignedAt(LocalDateTime.now());t.setUpdatedAt(LocalDateTime.now());return TicketResponse.from(tickets.save(t));}
 @Transactional public TicketResponse updateStatus(Long id,TicketStatus status){Ticket t=entity(id);t.setStatus(status);t.setUpdatedAt(LocalDateTime.now());return TicketResponse.from(tickets.save(t));}
 @Transactional public TicketResponse resolve(Long id,ResolveTicketRequest req){Ticket t=entity(id);t.setStatus(TicketStatus.RESOLVED);t.setResolutionMessage(req.getResolutionMessage());t.setResolvedAt(LocalDateTime.now());t.setUpdatedAt(LocalDateTime.now());return TicketResponse.from(tickets.save(t));}
 @Transactional public TicketResponse createIncident(Long id,CreateIncidentFromTicketRequest req){Ticket t=entity(id);if(t.getIncidentId()!=null)return TicketResponse.from(t);if(t.getProject()==null||t.getAssignee()==null)throw new IllegalArgumentException("Ticket must be triaged and assigned before creating an AI incident.");Incident i=incidents.createIncident(t.getTitle(),t.getDescription(),t.getProject().getId(),t.getAssignedTeam()==null?null:t.getAssignedTeam().getId(),t.getAssignee().getId(),req.getPriority()==null?t.getPriority():req.getPriority(),req.getSeverity()==null?t.getSeverity():req.getSeverity());i.setTicketId(t.getId()); incidents.updateIncident(i); t.setIncidentId(i.getId());t.setStatus(TicketStatus.IN_PROGRESS);t.setUpdatedAt(LocalDateTime.now());return TicketResponse.from(tickets.save(t));}
 private Ticket entity(Long id){return tickets.findById(id).orElseThrow(()->new IllegalArgumentException("Ticket not found: "+id));}
 private String nextTicketNumber(){return String.format("BUG-%05d",tickets.count()+1);}
}
