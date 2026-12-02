package com.codeguard.controller;

import com.codeguard.client.AgentServiceClient;
import com.codeguard.dto.ApprovalResponse;
import com.codeguard.dto.CreateIncidentRequest;
import com.codeguard.dto.IncidentHistoryResponse;
import com.codeguard.dto.IncidentResponse;
import com.codeguard.dto.InvestigationResponse;
import com.codeguard.dto.PatchRejectionRequest;
import com.codeguard.model.Incident;
import com.codeguard.model.IncidentStatus;
import com.codeguard.model.Ticket;
import com.codeguard.model.TicketStatus;
import com.codeguard.repository.TicketRepository;
import com.codeguard.service.IncidentHistoryService;
import com.codeguard.service.IncidentService;
import com.codeguard.service.InvestigationJobQueue;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.validation.Valid;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;

@RestController
@RequestMapping("/api/incidents")
public class IncidentController {

        private final IncidentService incidentService;
        private final AgentServiceClient agentServiceClient;
        private final ObjectMapper objectMapper;
        private final IncidentHistoryService incidentHistoryService;
        private final InvestigationJobQueue investigationJobQueue;
        private final TicketRepository ticketRepository;

        public IncidentController(
                        IncidentService incidentService,
                        AgentServiceClient agentServiceClient,
                        ObjectMapper objectMapper,
                        IncidentHistoryService incidentHistoryService,
                        InvestigationJobQueue investigationJobQueue,
                        TicketRepository ticketRepository) {

                this.incidentService = incidentService;
                this.agentServiceClient = agentServiceClient;
                this.objectMapper = objectMapper;
                this.incidentHistoryService = incidentHistoryService;
                this.investigationJobQueue = investigationJobQueue;
                this.ticketRepository = ticketRepository;
        }

        @PostMapping
        public ResponseEntity<IncidentResponse> createIncident(
                        @Valid @RequestBody CreateIncidentRequest request) {

                Incident incident = incidentService.createIncident(
                                request.getTitle(),
                                request.getDescription(),
                                request.getProjectId(),
                                request.getTeamId(),
                                request.getAssigneeId(),
                                request.getPriority(),
                                request.getSeverity());

                incidentHistoryService.record(
                                incident,
                                "CREATED",
                                "Incident created.");

                if (incident.getAssignee() != null) {

                        incidentHistoryService.record(
                                        incident,
                                        "ASSIGNED",
                                        "Incident assigned to "
                                                        + incident.getAssignee().getName());
                }

                return ResponseEntity.ok(
                                IncidentResponse.from(incident));
        }

        @GetMapping
        public ResponseEntity<List<IncidentResponse>> getIncidents() {

                List<IncidentResponse> responses = incidentService.getAllIncidents()
                                .stream()
                                .map(IncidentResponse::from)
                                .toList();

                return ResponseEntity.ok(responses);
        }

        @GetMapping("/{id}")
        public ResponseEntity<IncidentResponse> getIncident(
                        @PathVariable Long id) {

                Incident incident = incidentService.getIncident(id);

                return ResponseEntity.ok(
                                IncidentResponse.from(incident));
        }

        @GetMapping("/{id}/history")
        public ResponseEntity<List<IncidentHistoryResponse>> getHistory(
                        @PathVariable Long id) {

                incidentService.getIncident(id);

                List<IncidentHistoryResponse> history = incidentHistoryService
                                .getHistory(id)
                                .stream()
                                .map(IncidentHistoryResponse::from)
                                .toList();

                return ResponseEntity.ok(history);
        }

        @GetMapping("/{id}/execution")
        public ResponseEntity<JsonNode> getExecution(@PathVariable Long id) throws JsonProcessingException {
                Incident incident = incidentService.getIncident(id);
                com.fasterxml.jackson.databind.node.ObjectNode response = objectMapper.createObjectNode();
                response.set("investigation", incident.getInvestigationData() == null
                                ? objectMapper.nullNode()
                                : objectMapper.readTree(incident.getInvestigationData()));
                response.set("approval", incident.getApprovalData() == null
                                ? objectMapper.nullNode()
                                : objectMapper.readTree(incident.getApprovalData()));
                return ResponseEntity.ok(response);
        }

        @PostMapping("/{id}/investigate")
        public ResponseEntity<InvestigationResponse> investigate(
                        @PathVariable Long id) {

                Incident incident = incidentService.getIncident(id);

                if (incident.getStatus() == IncidentStatus.INVESTIGATING) {
                        com.fasterxml.jackson.databind.node.ObjectNode alreadyRunning =
                                        objectMapper.createObjectNode();
                        alreadyRunning.put("status", "INVESTIGATION_ALREADY_RUNNING");
                        alreadyRunning.put("message", "AI investigation is already running for this incident.");

                        return ResponseEntity.accepted().body(
                                        new InvestigationResponse(
                                                        id,
                                                        "INVESTIGATION_ALREADY_RUNNING",
                                                        alreadyRunning));
                }

                Long projectId = incident.getProject().getId();

                com.fasterxml.jackson.databind.node.ObjectNode queued =
                                objectMapper.createObjectNode();
                queued.put("status", "INVESTIGATION_QUEUED");
                queued.put("message",
                                "AI investigation has been queued and will execute asynchronously.");

                boolean submitted = investigationJobQueue.submit(id, projectId);

                if (!submitted) {
                        incidentService.updateStatus(
                                        id,
                                        IncidentStatus.INVESTIGATION_FAILED);

                        incidentHistoryService.record(
                                        incident,
                                        "INVESTIGATION_FAILED",
                                        "Investigation queue is full. Investigation was not started.");

                        com.fasterxml.jackson.databind.node.ObjectNode failure =
                                        objectMapper.createObjectNode();
                        failure.put("status", "INVESTIGATION_FAILED");
                        failure.put("error", "Investigation queue is currently full.");
                        failure.put("retryable", true);

                        return ResponseEntity.status(503).body(
                                        new InvestigationResponse(
                                                        id,
                                                        "INVESTIGATION_FAILED",
                                                        failure));
                }

                incidentService.updateStatus(
                                id,
                                IncidentStatus.INVESTIGATING);

                if (incident.getTicketId() != null) {
                        ticketRepository.findById(incident.getTicketId()).ifPresent(ticket -> {
                                if (ticket.getStatus() == TicketStatus.RESOLVED) {
                                        ticket.setStatus(TicketStatus.IN_PROGRESS);
                                        ticket.setUpdatedAt(LocalDateTime.now());
                                        ticketRepository.save(ticket);
                                }
                        });
                }

                incidentHistoryService.record(
                                incident,
                                "INVESTIGATION_QUEUED",
                                "AI investigation queued for asynchronous execution.");

                return ResponseEntity.accepted().body(
                                new InvestigationResponse(
                                                id,
                                                "INVESTIGATION_QUEUED",
                                                queued));
        }

        @PostMapping("/{id}/reject")
        public ResponseEntity<InvestigationResponse> reject(
                        @PathVariable Long id,
                        @Valid @RequestBody PatchRejectionRequest request) {

                Incident incident = incidentService.getIncident(id);

                if (incident.getStatus() == IncidentStatus.INVESTIGATING) {
                        com.fasterxml.jackson.databind.node.ObjectNode alreadyRunning =
                                        objectMapper.createObjectNode();
                        alreadyRunning.put("status", "INVESTIGATION_ALREADY_RUNNING");
                        alreadyRunning.put("message", "AI investigation is already running for this incident.");

                        return ResponseEntity.accepted().body(
                                        new InvestigationResponse(
                                                        id,
                                                        "INVESTIGATION_ALREADY_RUNNING",
                                                        alreadyRunning));
                }

                Long projectId = incident.getProject().getId();
                String feedback = request.getFeedback().trim();

                boolean submitted = investigationJobQueue.submit(id, projectId, feedback);
                if (!submitted) {
                        com.fasterxml.jackson.databind.node.ObjectNode failure =
                                        objectMapper.createObjectNode();
                        failure.put("status", "INVESTIGATION_FAILED");
                        failure.put("error", "Investigation queue is currently full.");
                        return ResponseEntity.status(503).body(
                                        new InvestigationResponse(id, "INVESTIGATION_FAILED", failure));
                }

                incidentService.updateStatus(id, IncidentStatus.INVESTIGATING);

                if (incident.getTicketId() != null) {
                        ticketRepository.findById(incident.getTicketId()).ifPresent(ticket -> {
                                if (ticket.getStatus() == TicketStatus.RESOLVED) {
                                        ticket.setStatus(TicketStatus.IN_PROGRESS);
                                        ticket.setUpdatedAt(LocalDateTime.now());
                                        ticketRepository.save(ticket);
                                }
                        });
                }

                incidentHistoryService.record(
                                incident,
                                "PATCH_REJECTED",
                                "Developer requested AI re-investigation with feedback: "
                                                + (feedback.length() > 300 ? feedback.substring(0, 300) + "..." : feedback));

                com.fasterxml.jackson.databind.node.ObjectNode queued = objectMapper.createObjectNode();
                queued.put("status", "INVESTIGATION_QUEUED");
                queued.put("message", "AI re-investigation queued with developer feedback.");

                return ResponseEntity.accepted().body(
                                new InvestigationResponse(id, "INVESTIGATION_QUEUED", queued));
        }

        @PostMapping("/{id}/approve")
        public ResponseEntity<ApprovalResponse> approve(
                        @PathVariable Long id) {

                Incident incident = incidentService.getIncident(id);

                // A retry after PATCH_FAILED must remain retryable. Do not reset
                // the persisted state to AWAITING_APPROVAL before the patch call.
                if (incident.getStatus() != IncidentStatus.PATCH_FAILED
                                && incident.getStatus() != IncidentStatus.VALIDATION_FAILED) {
                        incidentService.updateStatus(
                                        id,
                                        IncidentStatus.AWAITING_APPROVAL);
                }

                incidentHistoryService.record(
                                incident,
                                "HUMAN_APPROVAL",
                                "Human approval received. CodeGuard will create an isolated Git branch and pull request instead of modifying the registered repository working tree."
                                                + (incident.getStatus() == IncidentStatus.PATCH_FAILED
                                                                ? " Retrying patch application."
                                                                : ""));

                String result;
                try {
                        result = agentServiceClient.approve(id);
                } catch (Exception e) {
                        incidentService.updateStatus(
                                        id,
                                        IncidentStatus.PATCH_FAILED);

                        incidentHistoryService.record(
                                        incident,
                                        "PATCH_FAILED",
                                        "Patch application could not start: " + safeMessage(e));

                        com.fasterxml.jackson.databind.node.ObjectNode patchFailure = objectMapper.createObjectNode();
                        patchFailure.put("status", "PATCH_FAILED");
                        patchFailure.put("message", safeMessage(e));
                        patchFailure.put("retryable", true);

                        com.fasterxml.jackson.databind.node.ObjectNode validation = objectMapper.createObjectNode();
                        validation.put("status", "NOT_RUN");

                        return ResponseEntity.ok(
                                        new ApprovalResponse(
                                                        id,
                                                        "PATCH_APPLICATION_FAILED",
                                                        IncidentStatus.PATCH_FAILED.name(),
                                                        patchFailure,
                                                        validation));
                }

                try {

                        JsonNode root = objectMapper.readTree(result);

                        String status = root.path("status").asText();

                        JsonNode patch = root.path("patch");

                        JsonNode validation = root.path("validation");
                        incidentService.saveApprovalData(id, root.toString());

                        // -----------------------------------------
                        // GIT BRANCH + PULL REQUEST CREATED
                        // -----------------------------------------

                        if ("PR_CREATED".equals(status)
                                        || "BRANCH_PUSHED".equals(status)) {

                                incidentService.updateStatus(
                                                id,
                                                IncidentStatus.PR_OPENED);

                                JsonNode git = root.path("git");
                                JsonNode pullRequest = git.path("pull_request");
                                String branch = git.path("branch").asText();
                                String prUrl = pullRequest.path("url").asText();

                                String details = "Approved fix was committed to Git branch "
                                                + branch
                                                + (prUrl.isBlank()
                                                                ? "."
                                                                : " and a pull request was opened: " + prUrl);

                                incidentHistoryService.record(
                                                incident,
                                                "PR_OPENED",
                                                details);

                                incidentHistoryService.record(
                                                incident,
                                                "VALIDATION_PASSED",
                                                "Project validation passed on the isolated Git branch.");

                                if (incident.getTicketId() != null) {
                                        ticketRepository.findById(incident.getTicketId()).ifPresent(ticket -> {
                                                ticket.setStatus(TicketStatus.RESOLVED);
                                                ticket.setResolvedAt(LocalDateTime.now());
                                                ticket.setUpdatedAt(LocalDateTime.now());
                                                ticket.setResolutionMessage("Resolved via autonomous AI CodeGuard patch and validation.");
                                                ticketRepository.save(ticket);
                                        });
                                }
                        }

                        // -----------------------------------------
                        // LEGACY DIRECT-APPLY SUCCESS
                        // -----------------------------------------

                        else if ("INCIDENT_RESOLVED".equals(status)) {

                                incidentService.updateStatus(
                                                id,
                                                IncidentStatus.RESOLVED);

                                String branch = root.path("git").path("branch").asText("");
                                String commit = root.path("git").path("commit").asText("");
                                String shortSha = commit.length() > 10 ? commit.substring(0, 10) : commit;
                                int testsRun = validation.path("tests_run").asInt(0);
                                int testsPassed = validation.path("tests_passed").asInt(0);

                                incidentHistoryService.record(
                                                incident,
                                                "PATCH_APPLIED",
                                                "Approved patch validated on isolated worktree"
                                                                + (branch.isBlank() ? "" : " (" + branch + ")")
                                                                + (shortSha.isBlank() ? "." : " and committed [" + shortSha + "]."));

                                incidentHistoryService.record(
                                                incident,
                                                "VALIDATION_PASSED",
                                                "Project validation passed (" + testsPassed + "/" + testsRun + " check(s) passed, exit code " + validation.path("exit_code").asInt(0) + ").");

                                incidentHistoryService.record(
                                                incident,
                                                "RESOLVED",
                                                "Incident resolved and linked ticket updated.");

                                if (incident.getTicketId() != null) {
                                        ticketRepository.findById(incident.getTicketId()).ifPresent(ticket -> {
                                                ticket.setStatus(TicketStatus.RESOLVED);
                                                ticket.setResolvedAt(LocalDateTime.now());
                                                ticket.setUpdatedAt(LocalDateTime.now());
                                                ticket.setResolutionMessage("Resolved via autonomous AI CodeGuard patch and validation.");
                                                ticketRepository.save(ticket);
                                        });
                                }
                        }

                        // -----------------------------------------
                        // PATCH FAILED
                        // -----------------------------------------

                        else if ("PATCH_APPLICATION_FAILED".equals(status)
                                        || "PATCH_FAILED".equals(patch.path("status").asText())) {

                                incidentService.updateStatus(
                                                id,
                                                IncidentStatus.PATCH_FAILED);

                                String errMsg = root.path("message").asText(patch.path("message").asText("Approved patch could not be applied."));
                                if (patch.isObject()) {
                                        ((com.fasterxml.jackson.databind.node.ObjectNode) patch).put("status", "PATCH_FAILED");
                                        ((com.fasterxml.jackson.databind.node.ObjectNode) patch).put("message", errMsg);
                                }

                                incidentHistoryService.record(
                                                incident,
                                                "PATCH_FAILED",
                                                errMsg);
                        }

                        else if ("GIT_INTEGRATION_FAILED".equals(status)) {

                                incidentService.updateStatus(
                                                id,
                                                IncidentStatus.PATCH_FAILED);

                                String gitErr = root.path("message").asText("Git error occurred during patch application.");
                                if (patch.isObject()) {
                                        ((com.fasterxml.jackson.databind.node.ObjectNode) patch).put("status", "PATCH_FAILED");
                                        ((com.fasterxml.jackson.databind.node.ObjectNode) patch).put("message", gitErr);
                                }

                                incidentHistoryService.record(
                                                incident,
                                                "PATCH_FAILED",
                                                "Git integration failed: " + gitErr);
                        }

                        // -----------------------------------------
                        // VALIDATION FAILED
                        // -----------------------------------------

                        else if ("VALIDATION_FAILED".equals(
                                        validation.path("status").asText())) {

                                incidentService.updateStatus(
                                                id,
                                                IncidentStatus.VALIDATION_FAILED);

                                incidentHistoryService.record(
                                                incident,
                                                "VALIDATION_FAILED",
                                                "Patch validation failed.");
                        }

                        String persistedIncidentStatus = incidentService
                                        .getIncident(id)
                                        .getStatus()
                                        .name();

                        ApprovalResponse response = new ApprovalResponse(
                                        id,
                                        status,
                                        persistedIncidentStatus,
                                        patch,
                                        validation);

                        return ResponseEntity.ok(response);

                } catch (JsonProcessingException e) {

                        incidentHistoryService.record(
                                        incident,
                                        "APPROVAL_FAILED",
                                        "Invalid response received from Agent Service.");

                        throw new RuntimeException(
                                        "Invalid response received from Agent Service.",
                                        e);
                }
        }

        private String safeMessage(Exception e) {
                String message = e.getMessage();
                if (message == null || message.isBlank()) {
                        return e.getClass().getSimpleName();
                }
                String sanitized = message
                                .replaceAll("(?i)(bearer\\s+)[A-Za-z0-9._\\-]+", "$1[REDACTED]")
                                .replaceAll("(?i)(api[_-]?key|token|password|secret)\\s*[:=]\\s*[^\\s,;\"'}]+", "$1=[REDACTED]")
                                .replaceAll("AIza[0-9A-Za-z\\-_]{20,}", "[REDACTED_KEY]")
                                .replaceAll("gh[pousr]_[A-Za-z0-9]{10,}", "[REDACTED_TOKEN]")
                                .replaceAll("npg_[A-Za-z0-9]{10,}", "[REDACTED_CREDENTIAL]");
                return sanitized.length() > 500
                                ? sanitized.substring(0, 500)
                                : sanitized;
        }

}