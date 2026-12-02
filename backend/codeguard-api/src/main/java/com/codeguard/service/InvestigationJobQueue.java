package com.codeguard.service;

import com.codeguard.client.AgentServiceClient;
import com.codeguard.model.Incident;
import com.codeguard.model.IncidentStatus;
import com.codeguard.model.Project;
import com.codeguard.model.TicketStatus;
import com.codeguard.repository.ProjectRepository;
import com.codeguard.repository.TicketRepository;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Component;

import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.atomic.AtomicBoolean;

@Component
public class InvestigationJobQueue {

    private static final int MAX_QUEUE_SIZE = 50;

    private final BlockingQueue<InvestigationJob> queue =
            new LinkedBlockingQueue<>(MAX_QUEUE_SIZE);

    private final IncidentService incidentService;
    private final IncidentHistoryService incidentHistoryService;
    private final AgentServiceClient agentServiceClient;
    private final ObjectMapper objectMapper;
    private final TicketRepository ticketRepository;
    private final ProjectRepository projectRepository;

    private final AtomicBoolean running = new AtomicBoolean(true);
    private Thread workerThread;

    public InvestigationJobQueue(
            IncidentService incidentService,
            IncidentHistoryService incidentHistoryService,
            AgentServiceClient agentServiceClient,
            ObjectMapper objectMapper,
            TicketRepository ticketRepository,
            ProjectRepository projectRepository) {

        this.incidentService = incidentService;
        this.incidentHistoryService = incidentHistoryService;
        this.agentServiceClient = agentServiceClient;
        this.objectMapper = objectMapper;
        this.ticketRepository = ticketRepository;
        this.projectRepository = projectRepository;
    }

    @PostConstruct
    public void start() {
        workerThread = new Thread(this::processJobs, "codeguard-investigation-worker");
        workerThread.setDaemon(true);
        workerThread.start();

        System.out.println("========================================");
        System.out.println("CODEGUARD INVESTIGATION WORKER STARTED");
        System.out.println("MAX QUEUE SIZE: " + MAX_QUEUE_SIZE);
        System.out.println("========================================");
    }

    public boolean submit(Long incidentId, Long projectId) {
        return submit(incidentId, projectId, null);
    }

    public boolean submit(Long incidentId, Long projectId, String reviewFeedback) {
        return queue.offer(new InvestigationJob(incidentId, projectId, reviewFeedback));
    }

    public int getQueueSize() {
        return queue.size();
    }

    private void processJobs() {
        while (running.get()) {
            try {
                InvestigationJob job = queue.take();
                process(job);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                if (!running.get()) {
                    break;
                }
            } catch (Exception e) {
                System.err.println("Unexpected investigation worker error: " + safeMessage(e));
            }
        }
    }

    private void process(InvestigationJob job) {
        Long incidentId = job.incidentId();

        try {
            Incident incident = incidentService.getIncident(incidentId);

            System.out.println();
            System.out.println("========================================");
            System.out.println("CODEGUARD ASYNC INVESTIGATION");
            System.out.println("INCIDENT ID: " + incidentId);
            System.out.println("QUEUE SIZE: " + queue.size());
            System.out.println("========================================");

            String projectName = job.projectId() != null
                    ? projectRepository.findById(job.projectId())
                            .map(Project::getName)
                            .orElse("Project #" + job.projectId())
                    : "Unknown Project";
            incidentService.updateStatus(incidentId, IncidentStatus.INVESTIGATING);
            incidentHistoryService.record(
                    incident,
                    "INVESTIGATION_STARTED",
                    "Background worker picked up Incident #" + incidentId + " for \"" + projectName + "\" and connected to Agent Service.");

            String result = agentServiceClient.investigate(incident, job.projectId(), job.reviewFeedback());
            handleAgentResult(incidentId, result);

        } catch (Exception e) {
            handleFailure(incidentId, e);
        }
    }

    private void handleAgentResult(Long incidentId, String result) {
        Incident incident = incidentService.getIncident(incidentId);

        try {
            JsonNode root = objectMapper.readTree(result);
            String status = root.path("status").asText();
            JsonNode investigation = root.path("investigation");

            incidentService.saveInvestigationData(incidentId, investigation.toString());

            if ("ALREADY_RESOLVED".equals(status)) {
                incidentService.updateStatus(incidentId, IncidentStatus.ALREADY_RESOLVED);
                incidentHistoryService.record(
                        incident,
                        "ALREADY_RESOLVED",
                        "AI verified that the reported issue is already fixed in the current code.");

                incidentService.updateStatus(incidentId, IncidentStatus.RESOLVED);
                incidentHistoryService.record(
                        incident,
                        "RESOLVED",
                        "Incident resolved without requiring a new code change.");
                if (incident.getTicketId() != null) {
                    ticketRepository.findById(incident.getTicketId()).ifPresent(ticket -> {
                        ticket.setStatus(TicketStatus.RESOLVED);
                        ticket.setResolvedAt(java.time.LocalDateTime.now());
                        ticket.setUpdatedAt(java.time.LocalDateTime.now());
                        ticket.setResolutionMessage("Verified already fixed in repository by CodeGuard AI.");
                        ticketRepository.save(ticket);
                    });
                }
                return;
            }

            if ("INVESTIGATION_COMPLETED".equals(status)) {
                JsonNode runtime = investigation.path("agent_runtime");
                int toolCalls = runtime.path("tool_requests").asInt(0);
                int readCalls = runtime.path("read_file_requests").asInt(0);
                String rootCauseText = sanitizeSensitive(investigation.path("root_cause").asText("Root cause identified."));
                if (rootCauseText.length() > 260) rootCauseText = rootCauseText.substring(0, 260) + "…";

                incidentHistoryService.record(
                        incident,
                        "CODE_SCAN_COMPLETED",
                        "Code inspection finished (" + readCalls + " file reads, " + toolCalls + " repository tool operations).");

                incidentService.updateStatus(
                        incidentId,
                        IncidentStatus.ROOT_CAUSE_IDENTIFIED);
                incidentHistoryService.record(
                        incident,
                        "ROOT_CAUSE_IDENTIFIED",
                        "Root cause diagnosed: " + rootCauseText);

                JsonNode fix = investigation.path("fix");
                String fixStatus = fix.path("status").asText();
                boolean hasPatch = "PATCH_GENERATED".equals(fixStatus)
                        || fix.hasNonNull("patch")
                        || (fix.path("patches").isArray() && fix.path("patches").size() > 0);

                if (hasPatch) {
                    int fileCount = fix.path("patches").isArray() && fix.path("patches").size() > 0
                            ? fix.path("patches").size()
                            : (fix.hasNonNull("patch") ? 1 : 0);
                    incidentService.updateStatus(
                            incidentId,
                            IncidentStatus.PATCH_GENERATED);
                    incidentHistoryService.record(
                            incident,
                            "PATCH_GENERATED",
                            "Generated verified patch bundle (" + fileCount + " file" + (fileCount == 1 ? "" : "s") + ") for human review.");

                    incidentService.updateStatus(
                            incidentId,
                            IncidentStatus.AWAITING_APPROVAL);
                    incidentHistoryService.record(
                            incident,
                            "AWAITING_APPROVAL",
                            "Patch & diff ready in UI — waiting for developer approval before modifying repository.");
                }
                return;
            }

            handleFailure(
                    incidentId,
                    new RuntimeException(
                            "Agent returned unexpected investigation status: " + status));

        } catch (JsonProcessingException e) {
            handleFailure(
                    incidentId,
                    new RuntimeException(
                            "Invalid response received from Agent Service.", e));
        }
    }

    private void handleFailure(Long incidentId, Exception e) {
        try {
            Incident incident = incidentService.getIncident(incidentId);
            incidentService.updateStatus(
                    incidentId,
                    IncidentStatus.INVESTIGATION_FAILED);
            incidentHistoryService.record(
                    incident,
                    "INVESTIGATION_FAILED",
                    "AI investigation failed: " + safeMessage(e));

            System.err.println(
                    "Investigation failed for incident " + incidentId + ": " + safeMessage(e));
        } catch (Exception persistenceError) {
            System.err.println(
                    "Could not persist investigation failure for incident "
                            + incidentId + ": " + safeMessage(persistenceError));
        }
    }

    private String safeMessage(Exception e) {
        String message = e.getMessage();
        if (message == null || message.isBlank()) {
            return e.getClass().getSimpleName();
        }
        String sanitized = sanitizeSensitive(message);
        return sanitized.length() > 500 ? sanitized.substring(0, 500) : sanitized;
    }

    private String sanitizeSensitive(String input) {
        if (input == null) return "";
        return input
                .replaceAll("(?i)(bearer\\s+)[A-Za-z0-9._\\-]+", "$1[REDACTED]")
                .replaceAll("(?i)(api[_-]?key|token|password|secret)\\s*[:=]\\s*[^\\s,;\"'}]+", "$1=[REDACTED]")
                .replaceAll("AIza[0-9A-Za-z\\-_]{20,}", "[REDACTED_KEY]")
                .replaceAll("gh[pousr]_[A-Za-z0-9]{10,}", "[REDACTED_TOKEN]")
                .replaceAll("npg_[A-Za-z0-9]{10,}", "[REDACTED_CREDENTIAL]");
    }

    @PreDestroy
    public void shutdown() {
        running.set(false);
        if (workerThread != null) {
            workerThread.interrupt();
        }
        System.out.println("CodeGuard investigation worker stopped.");
    }
}
