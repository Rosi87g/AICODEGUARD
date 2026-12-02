import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, CheckCircle2, Clock3, Code2, FolderOpen, GitBranch, GitPullRequest, Play, ShieldCheck, Timer, Zap, X } from "lucide-react";
import { approveIncident, getAgentLiveSteps, getIncident, getIncidentExecution, getIncidentHistory, getProject, investigateIncident, rejectIncidentPatch, setupAgentEnvironment } from "../api/codeGuardApi";
import StatusBadge from "../components/StatusBadge";
import AgentTimeline from "../components/AgentTimeline";
import AgentLiveWorkflow from "../components/AgentLiveWorkflow";
import RootCauseCard from "../components/RootCauseCard";
import PatchViewer from "../components/PatchViewer";
import ValidationCard from "../components/ValidationCard";
import AgentRuntimePanel from "../components/AgentRuntimePanel";

function formatDuration(ms) {
    if (!ms) return "—";
    const seconds = Math.floor(ms / 1000);
    if (seconds < 60) return `${seconds}.${Math.floor((ms % 1000) / 100)}s`;
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function formatPeriod(start, end) {
    if (!start && !end) return "Runtime not recorded";
    const format = (value) => {
        if (!value) return "—";
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return "—";
        return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    };
    return `${format(start)} → ${format(end)}`;
}

function IncidentDetails({ incident, onBack }) {
    const storageKey = `codeguard-investigation-${incident.id}`;
    const timingKey = `codeguard-timing-${incident.id}`;
    const [data, setData] = useState(incident);
    const [project, setProject] = useState(null);
    const [investigation, setInvestigation] = useState(() => {
        try { return JSON.parse(sessionStorage.getItem(storageKey) || "null"); } catch { return null; }
    });
    const [history, setHistory] = useState([]);
    const [liveSteps, setLiveSteps] = useState([]);
    const [loading, setLoading] = useState(false);
    const [action, setAction] = useState("");
    const [error, setError] = useState("");
    const [rejectOpen, setRejectOpen] = useState(false);
    const [rejectFeedback, setRejectFeedback] = useState("");
    const [rejecting, setRejecting] = useState(false);
    const [timing, setTiming] = useState(() => {
        try { return JSON.parse(sessionStorage.getItem(timingKey) || "{}") || {}; } catch { return {}; }
    });

    async function refresh() {
        const [incidentResult, historyResult, executionResult] = await Promise.all([
            getIncident(incident.id),
            getIncidentHistory(incident.id),
            getIncidentExecution(incident.id).catch(() => null),
        ]);
        const projId = incident.projectId || incidentResult?.projectId || incidentResult?.project?.id;
        let projectResult = null;
        if (projId && projId !== "undefined") {
            try { projectResult = await getProject(projId); } catch {}
        }
        setData(incidentResult);
        setHistory(historyResult);
        setProject(projectResult);
        const persisted = executionResult?.investigation || null;
        const stored = (() => { try { return JSON.parse(sessionStorage.getItem(storageKey) || "null"); } catch { return null; } })();
        if (persisted) {
            const merged = { ...(stored || {}), ...persisted };
            if (executionResult?.approval) {
                merged.patch_result = executionResult.approval.patch;
                merged.validation = executionResult.approval.validation;
                merged.approval_runtime = executionResult.approval.agent_runtime?.approval;
                merged.validation_runtime = executionResult.approval.agent_runtime?.validation;
            }
            setInvestigation(merged);
            sessionStorage.setItem(storageKey, JSON.stringify(merged));
            if (Array.isArray(merged.workflow_steps) && merged.workflow_steps.length > 0) {
                setLiveSteps(merged.workflow_steps);
            }
        } else if (stored) {
            setInvestigation(stored);
            if (Array.isArray(stored.workflow_steps) && stored.workflow_steps.length > 0) {
                setLiveSteps(stored.workflow_steps);
            }
        }
        return incidentResult;
    }

    useEffect(() => {
        let cancelled = false;

        async function init() {
            try {
                const inc = await refresh();
                const liveRes = await getAgentLiveSteps(incident.id);
                if (!cancelled && Array.isArray(liveRes?.steps) && liveRes.steps.length > 0) {
                    setLiveSteps(liveRes.steps);
                }
                if (!cancelled && inc && inc.status === "INVESTIGATING") {
                    setLoading(true);
                    setAction("AI agents are scanning code, tracing execution, and diagnosing root cause...");
                    const started = performance.now();
                    await pollInvestigationUntilComplete();
                    if (!cancelled) {
                        saveTiming({
                            ...timing,
                            investigationMs: Math.round(performance.now() - started),
                        });
                        await refresh();
                        setLoading(false);
                        setAction("");
                    }
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err.message || "Unable to load incident.");
                    setLoading(false);
                }
            }
        }

        init();
        return () => { cancelled = true; };
    }, [incident.id]);

    useEffect(() => {
        if (!loading && data?.status !== "INVESTIGATING") return;
        let active = true;
        const fetchLive = async () => {
            const res = await getAgentLiveSteps(incident.id);
            if (active && Array.isArray(res?.steps) && res.steps.length > 0) {
                setLiveSteps(res.steps);
            }
        };
        fetchLive();
        const timer = setInterval(fetchLive, 1000);
        return () => {
            active = false;
            clearInterval(timer);
        };
    }, [incident.id, loading, data?.status]);

    function saveInvestigation(value) {
        setInvestigation(value);
        sessionStorage.setItem(storageKey, JSON.stringify(value));
    }

    function saveTiming(value) {
        setTiming(value);
        sessionStorage.setItem(timingKey, JSON.stringify(value));
    }

    function isInvestigationRunning(status) {
        return status === "INVESTIGATING";
    }

    async function pollInvestigationUntilComplete() {
        const pollInterval = 2000;

        while (true) {
            const [incidentResult, historyResult, executionResult] = await Promise.all([
                getIncident(incident.id),
                getIncidentHistory(incident.id),
                getIncidentExecution(incident.id).catch(() => null),
            ]);

            setData(incidentResult);
            setHistory(historyResult);

            const persisted = executionResult?.investigation || null;
            const stored = (() => {
                try {
                    return JSON.parse(sessionStorage.getItem(storageKey) || "null");
                } catch {
                    return null;
                }
            })();

            if (persisted) {
                const merged = { ...(stored || {}), ...persisted };

                if (executionResult?.approval) {
                    merged.patch_result = executionResult.approval.patch;
                    merged.validation = executionResult.approval.validation;
                    merged.approval_runtime = executionResult.approval.agent_runtime?.approval;
                    merged.validation_runtime = executionResult.approval.agent_runtime?.validation;
                }

                saveInvestigation(merged);
            } else if (stored) {
                setInvestigation(stored);
            }

            if (!isInvestigationRunning(incidentResult.status)) {
                break;
            }

            await new Promise((resolve) => setTimeout(resolve, pollInterval));
        }
    }

    async function handleInvestigate() {
        setLoading(true);
        setError("");
        setAction("Investigation queued. AI agents are starting...");
        setInvestigation(null);
        setLiveSteps([]);
        sessionStorage.removeItem(storageKey);
        const started = performance.now();

        try {
            const result = await investigateIncident(incident.id);

            if (result?.status === "INVESTIGATION_FAILED") {
                setError(result?.investigation?.error || "Investigation could not be queued.");
                await refresh();
                return;
            }

            setData((current) => ({
                ...current,
                status: "INVESTIGATING",
            }));

            setAction("AI investigation is running in the background...");

            await pollInvestigationUntilComplete();

            saveTiming({
                ...timing,
                investigationMs: Math.round(performance.now() - started),
            });

            await refresh();
        } catch (err) {
            setError(err.message || "Unable to start investigation.");
            saveTiming({
                ...timing,
                investigationMs: Math.round(performance.now() - started),
            });
        } finally {
            setLoading(false);
            setAction("");
        }
    }

    async function handleEnvironmentSetup() {
        setLoading(true);
        setError("");
        setAction("Installing approved project dependencies...");
        const started = performance.now();

        try {
            const setupResult = await setupAgentEnvironment(incident.id);
            const elapsed = Math.round(performance.now() - started);

            saveInvestigation({
                ...(investigation || {}),
                environment_setup: setupResult,
                validation: {
                    ...(investigation?.validation || {}),
                    environment_setup: setupResult,
                },
            });
            saveTiming({ ...timing, environmentSetupMs: elapsed });

            if (setupResult?.status !== "ENVIRONMENT_SETUP_COMPLETED") {
                setError(
                    setupResult?.message ||
                    "Project dependency installation failed."
                );
                await refresh();
                return;
            }

            setAction("Dependencies installed. Running validation...");

            const result = await approveIncident(incident.id);
            const validationStatus = result?.validation?.status;

            saveInvestigation({
                ...(investigation || {}),
                environment_setup: setupResult,
                validation: result?.validation,
                patch_result: result?.patch,
                approval_runtime: result?.agent_runtime?.approval,
                validation_runtime: result?.agent_runtime?.validation,
            });

            if (result?.incidentStatus) {
                setData((current) => ({
                    ...current,
                    status: result.incidentStatus,
                }));
            }

            if (validationStatus === "ENVIRONMENT_SETUP_REQUIRED") {
                setError("Project dependencies are still required before validation can run.");
            } else if (validationStatus === "VALIDATION_FAILED") {
                setError("Dependencies were installed, but project validation failed. Review the validation results.");
            }

            await refresh();
        } catch (err) {
            setError(err.message || "Dependency installation failed.");
            saveTiming({ ...timing, environmentSetupMs: Math.round(performance.now() - started) });
        } finally {
            setLoading(false);
            setAction("");
        }
    }

    async function handleRejectPatch() {
        const feedback = rejectFeedback.trim();
        if (!feedback) {
            setError("Please explain what is wrong with the proposed patch before rejecting it.");
            return;
        }

        setRejecting(true);
        setLoading(true);
        setError("");
        setAction("Patch rejected. Queueing a fresh AI investigation with your feedback...");

        try {
            const result = await rejectIncidentPatch(incident.id, feedback);

            if (result?.status !== "INVESTIGATION_QUEUED") {
                throw new Error(result?.investigation?.message || "The AI retry could not be queued.");
            }

            setRejectOpen(false);
            setRejectFeedback("");
            setInvestigation(null);
            setLiveSteps([]);
            sessionStorage.removeItem(storageKey);
            setData((current) => ({ ...current, status: "INVESTIGATING" }));
            setAction("AI is re-investigating the issue using your review feedback...");

            await pollInvestigationUntilComplete();
            await refresh();
        } catch (err) {
            setError(err.message || "Unable to reject the patch and retry the investigation.");
        } finally {
            setRejecting(false);
            setLoading(false);
            setAction("");
        }
    }

    async function handleApprove() {
        setLoading(true);
        setError("");
        setAction("Creating isolated Git branch, applying the fix, and running validation...");
        const started = performance.now();
        try {
            const result = await approveIncident(incident.id);
            const elapsed = Math.round(performance.now() - started);
            const patchStatus = result?.patch?.status;
            const validationStatus = result?.validation?.status;
            const approvalFailed =
                result?.status === "PATCH_APPLICATION_FAILED" ||
                patchStatus === "PATCH_FAILED" ||
                result?.status === "APPROVAL_FAILED";

            if (result?.incidentStatus) {
                setData((current) => ({
                    ...current,
                    status: result.incidentStatus,
                }));
            }

            saveInvestigation({
                ...(investigation || {}),
                validation: result?.validation,
                patch_result: result?.patch,
                agent_runtime: (investigation?.agent_runtime || {}),
                approval_runtime: result?.agent_runtime?.approval,
                validation_runtime: result?.agent_runtime?.validation,
            });
            saveTiming({ ...timing, approvalMs: elapsed });

            if (approvalFailed) {
                const patchMessage =
                    result?.patch?.message ||
                    result?.message ||
                    "The approved patch could not be applied to the current repository.";

                // The backend is authoritative, but keep the UI state immediately
                // consistent with the approval response. This prevents a stale
                // AWAITING_APPROVAL badge from hiding the retry action when the
                // GET /incidents/{id} response has not caught up yet.
                setData((current) => ({
                    ...current,
                    status: "PATCH_FAILED",
                }));

                const failedInvestigation = {
                    ...(investigation || {}),
                    validation: result?.validation,
                    patch_result: result?.patch,
                    approval_runtime: result?.agent_runtime?.approval,
                    validation_runtime: result?.agent_runtime?.validation,
                };
                saveInvestigation(failedInvestigation);
                setError(`Patch application failed: ${patchMessage}`);

                // Refresh the server state, but do not let a stale response
                // put the UI back into AWAITING_APPROVAL after a confirmed failure.
                try {
                    await refresh();
                } catch (refreshError) {
                    console.error("Failed to refresh incident after patch failure:", refreshError);
                }
                setData((current) =>
                    current.status === "AWAITING_APPROVAL"
                        ? { ...current, status: "PATCH_FAILED" }
                        : current
                );
                return;
            }

            if (validationStatus === "VALIDATION_FAILED") {
                const detail =
                    result?.validation?.reason ||
                    result?.validation?.validation_results?.find((r) => r.status !== "VALIDATION_PASSED")?.reason ||
                    (result?.validation?.tests_failed ? `${result.validation.tests_failed} test(s) failed.` : "");
                setError(
                    "Patch was applied, but project validation failed." +
                    (detail ? ` ${detail}` : " Review the validation results below before retrying.")
                );
                await refresh();
                return;
            }

            await refresh();
        } catch (err) {
            setError(err.message || "Patch approval failed.");
            saveTiming({ ...timing, approvalMs: Math.round(performance.now() - started) });
        } finally {
            setLoading(false);
            setAction("");
        }
    }

    const invDetails =
        investigation?.investigation && typeof investigation.investigation === "object"
            ? investigation.investigation
            : investigation;
    const rootCause = invDetails?.root_cause ?? investigation?.root_cause;
    const affectedFiles = Array.isArray(invDetails?.affected_files)
        ? invDetails.affected_files
        : (Array.isArray(investigation?.affected_files) ? investigation.affected_files : []);
    const evidenceItems = Array.isArray(invDetails?.evidence)
        ? invDetails.evidence
        : (Array.isArray(investigation?.evidence) ? investigation.evidence : []);
    const confidenceValue = (typeof rootCause === "object" && rootCause !== null ? rootCause.confidence : undefined) ?? invDetails?.confidence ?? investigation?.confidence;
    const codeAnalysis = invDetails?.code_analysis || investigation?.code_analysis;
    const logAnalysis = invDetails?.log_analysis || investigation?.log_analysis;
    const investigationError = invDetails?.error || investigation?.error;
    const fix = investigation?.fix;
    const fixFiles = fix?.files_to_modify || fix?.patches?.map((patch) => patch?.file).filter(Boolean) || (fix?.patch?.file ? [fix.patch.file] : []);
    const validation = investigation?.validation;
    const environmentSetupRequired = validation?.status === "ENVIRONMENT_SETUP_REQUIRED";
    const hasAnyPatch = Boolean(
        fix?.status === "PATCH_GENERATED" ||
        fix?.patch ||
        (Array.isArray(fix?.patches) && fix.patches.length > 0)
    );
    const currentStatus = data?.status || "";
    const resolved = currentStatus === "RESOLVED";
    const isRunning = loading || isInvestigationRunning(currentStatus);
    const canInvestigate =
        !isRunning &&
        !resolved &&
        currentStatus !== "ALREADY_RESOLVED" &&
        (
            currentStatus === "INVESTIGATION_FAILED" ||
            currentStatus === "VALIDATION_FAILED" ||
            (!investigation && ["CREATED", "ASSIGNED"].includes(currentStatus)) ||
            (!hasAnyPatch && ["ROOT_CAUSE_IDENTIFIED", "PATCH_NOT_GENERATED"].includes(currentStatus))
        );
    const patchFailed =
        currentStatus === "PATCH_FAILED" ||
        investigation?.patch_result?.status === "PATCH_FAILED";
    const canApprove =
        hasAnyPatch &&
        ["ROOT_CAUSE_IDENTIFIED", "PATCH_GENERATED", "AWAITING_APPROVAL", "PATCH_FAILED", "VALIDATION_FAILED"].includes(currentStatus);
    const canImprove = !isRunning && (resolved || currentStatus === "PR_OPENED" || currentStatus === "ALREADY_RESOLVED");
    const latestHistory = useMemo(() => (Array.isArray(history) ? history : []).slice().reverse(), [history]);
    const investigationRuntime = invDetails?.agent_runtime || investigation?.agent_runtime || null;
    const approvalRuntime = investigation?.approval_runtime || investigation?.agent_runtime?.approval || null;
    const validationRuntime = investigation?.validation_runtime || validation?.agent_runtime || investigation?.agent_runtime?.validation || null;
    const investigationMs = investigationRuntime?.duration_ms ?? timing.investigationMs;
    const approvalMs = approvalRuntime?.duration_ms ?? timing.approvalMs;
    const validationMs = validationRuntime?.duration_ms;
    const totalMs = (investigationMs || 0) + (approvalMs || 0) + (validationMs || 0);
    const hasExecutionTelemetry = Boolean(investigationRuntime || approvalRuntime || validationRuntime || investigation);

    return (
        <div className="page details-page">
            <button className="back-button" onClick={onBack}><ArrowLeft size={16} /> Back to Incidents</button>
            {error && <div className="error-banner">{error}</div>}
            {!error && data.status === "INVESTIGATION_FAILED" && investigationError && (
                <div className="error-banner">{investigationError}</div>
            )}

            <div className="details-header">
                <div>
                    <div className="incident-heading"><span className="detail-id">#{data.id}</span><StatusBadge status={data.status} /></div>
                    <h1>{data.title}</h1>
                    <p>{data.description}</p>
                    <div className="detail-meta"><span>{data.projectName || "Unknown project"}</span><span className={`severity ${(data.severity || "medium").toLowerCase()}`}>{data.severity || "MEDIUM"}</span><span>Priority {data.priority || "-"}</span><span>Created {new Date(data.createdAt).toLocaleString()}</span></div>
                </div>
                {canInvestigate && (
                    <button className="primary-button large" onClick={handleInvestigate} disabled={loading}>
                        <Play size={17} /> {loading ? "Investigation running..." : ["CREATED", "ASSIGNED"].includes(data.status) ? "Start Investigation" : "Re-investigate"}
                    </button>
                )}
                {resolved && (
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                        <div className="resolved-pill"><CheckCircle2 size={17} /> Incident Resolved</div>
                        <button className="secondary-button" onClick={handleInvestigate} disabled={loading}>
                            <Play size={15} /> Re-investigate &amp; Improve
                        </button>
                    </div>
                )}
                {!resolved && canImprove && (
                    <button className="secondary-button" onClick={handleInvestigate} disabled={loading}>
                        <Play size={15} /> Re-investigate &amp; Improve
                    </button>
                )}
            </div>

            {action && <div className="action-banner"><div className="spinner" />{action}</div>}

            {(investigation || loading || liveSteps.length > 0 || data?.status === "INVESTIGATING") && (
                <div className="details-section">
                    <div className="section-header" style={{ marginBottom: "10px" }}><div><span className="live-kicker">LIVE EXECUTION</span><h2>AI Investigation</h2></div><div className="agent-online"><span /> AGENT RUNTIME</div></div>
                    <AgentLiveWorkflow
                        steps={liveSteps.length ? liveSteps : (investigation?.workflow_steps || [])}
                        running={loading || data?.status === "INVESTIGATING"}
                    />
                    <AgentTimeline investigation={investigation} running={loading || data?.status === "INVESTIGATING"} incidentStatus={data?.status} />
                    {investigation && (
                        <details style={{ marginTop: "10px" }}>
                            <summary style={{ cursor: "pointer", fontSize: "12px", fontWeight: 600, color: "#94a3b8", padding: "8px 12px", background: "rgba(15, 23, 42, 0.5)", borderRadius: "8px", border: "1px solid rgba(148, 163, 184, 0.15)" }}>
                                Detailed Agent Telemetry, Model Requests & Raw I/O
                            </summary>
                            <div style={{ marginTop: "10px" }}>
                                <AgentRuntimePanel investigation={investigation} approvalRuntime={investigation?.approval_runtime || null} />
                            </div>
                        </details>
                    )}
                </div>
            )}

            {investigation && (
                <>
                    <div className="runtime-metrics">
                        <div className="runtime-metric"><Timer size={16} /><span>Investigation runtime</span><strong>{formatDuration(investigationMs)}</strong></div>
                        <div className="runtime-metric"><Zap size={16} /><span>Patch approval + apply</span><strong>{formatDuration(approvalMs)}</strong></div>
                        <div className="runtime-metric"><Code2 size={16} /><span>Code evidence</span><strong>{(codeAnalysis || affectedFiles.length > 0 || evidenceItems.length > 0) ? `Collected (${affectedFiles.length || evidenceItems.length} file${(affectedFiles.length || evidenceItems.length) === 1 ? "" : "s"})` : "Pending"}</strong></div>
                        <div className="runtime-metric"><GitBranch size={16} /><span>Resolution runtime</span><strong>{formatDuration(totalMs)}</strong></div>
                    </div>

                    <div className="workspace-grid">
                        <div className="details-grid">
                            <RootCauseCard rootCause={rootCause} fallbackConfidence={confidenceValue} fallbackEvidence={evidenceItems} />
                            <div className="analysis-card">
                                <div className="section-card-header"><div className="section-title-group"><div className="section-icon error-icon"><ShieldCheck size={18} /></div><div><h3>Evidence Console</h3><p>Signals collected by the agent graph</p></div></div></div>
                                <div className="evidence-summary">
                                    <div><span>Code analysis</span><strong>{(codeAnalysis || affectedFiles.length > 0) ? `Completed (${affectedFiles.length || 1} file${affectedFiles.length === 1 ? "" : "s"})` : "Pending"}</strong></div>
                                    <div><span>Log &amp; evidence signals</span><strong>{(logAnalysis || evidenceItems.length > 0) ? `Completed (${evidenceItems.length || 1} item${evidenceItems.length === 1 ? "" : "s"})` : "Pending"}</strong></div>
                                    <div><span>Root cause confidence</span><strong>{confidenceValue ? `${Math.round(confidenceValue <= 1 ? confidenceValue * 100 : confidenceValue)}%` : "—"}</strong></div>
                                </div>
                                {logAnalysis?.failure_summary && <div className="failure-message">{logAnalysis.failure_summary}</div>}
                            </div>
                        </div>
                    </div>

                    {fix && <div className="details-section"><PatchViewer
                        fix={fix}
                        repositoryPath={project?.repositoryPath}
                        projectId={data.projectId || project?.id}
                        incidentStatus={currentStatus}
                        onReject={(canApprove || canInvestigate || canImprove) ? () => setRejectOpen(true) : null}
                        rejecting={rejecting}
                    />
                        {environmentSetupRequired && (
                            <div className="approval-panel approval-panel-failed">
                                <div>
                                    <div className="approval-title">
                                        <ShieldCheck size={18} />
                                        Project setup approval required
                                    </div>
                                    <p>
                                        CodeGuard has applied the approved patch, but validation cannot start because the project's Node.js dependencies are missing.
                                    </p>
                                    <div className="approval-checks">
                                        <span>✓ package-lock.json detected</span>
                                        <span>✓ npm ci will be used</span>
                                        <span>✓ dependencies installed only after approval</span>
                                    </div>
                                </div>
                                <button className="approve-button" onClick={handleEnvironmentSetup} disabled={loading}>
                                    <ShieldCheck size={18} />
                                    {loading ? "Installing dependencies..." : "Approve & Install Dependencies"}
                                </button>
                            </div>
                        )}

                        {!canApprove && !environmentSetupRequired && fix?.status === "PATCH_NOT_GENERATED" && canInvestigate && (
                            <div className="approval-panel approval-panel-failed">
                                <div>
                                    <div className="approval-title">
                                        <ShieldCheck size={18} />
                                        Patch generation incomplete — Re-investigation available
                                    </div>
                                    <p>
                                        {fix?.reason || "Root cause was identified, but no valid patch bundle was produced. Click Re-investigate to generate and verify the patch."}
                                    </p>
                                </div>
                                <button className="primary-button large" onClick={handleInvestigate} disabled={loading}>
                                    <Play size={17} /> {loading ? "Investigation running..." : "Re-investigate"}
                                </button>
                            </div>
                        )}

                        {canApprove && !environmentSetupRequired && (
                            <div className={`approval-panel ${patchFailed ? "approval-panel-failed" : ""}`}>
                                <div>
                                    <div className="approval-title">
                                        <ShieldCheck size={18} />
                                        {patchFailed ? "Git patch operation failed" : "Human approval required"}
                                    </div>
                                    <p>
                                        {patchFailed
                                            ? (investigation?.patch_result?.message ||
                                                latestHistory.find((h) => h.eventType === "PATCH_FAILED")?.details ||
                                                "The registered repository was not modified by the failed attempt. Review the current diff and retry.")
                                            : "Review the exact diff above. After approval, CodeGuard creates an isolated Git branch, applies the patch there, runs validation, and commits the fix."}
                                    </p>
                                    <div className="approval-checks">
                                        <span>✓ exact file shown</span>
                                        <span>✓ source diff shown</span>
                                        <span>✓ isolated branch + validation</span>
                                        <span>✓ pull request opened after validation</span>
                                    </div>
                                </div>
                                <button className="approve-button" onClick={handleApprove} disabled={loading}>
                                    <ShieldCheck size={18} />
                                    {loading
                                        ? "Applying & validating..."
                                        : patchFailed
                                            ? "Retry Patch Application"
                                            : "Approve & Apply Patch"}
                                </button>
                            </div>
                        )}
                    </div>}

                    {(investigation?.patch_result?.git?.pull_request?.url || (resolved && investigation?.patch_result?.status === "PATCH_APPLIED")) && (
                        <section className="analysis-card git-pr-card">
                            <div className="section-card-header">
                                <div className="section-title-group">
                                    <div className="section-icon patch-icon"><GitPullRequest size={18} /></div>
                                    <div>
                                        <h3>{investigation?.patch_result?.git?.pull_request?.url ? "Pull Request Opened" : "Applied & Committed to Repository"}</h3>
                                        <p>
                                            {investigation?.patch_result?.git?.pull_request?.url
                                                ? "The approved fix was committed and pushed from an isolated CodeGuard branch."
                                                : "The validated patch and regression test were written directly to the project workspace and committed."}
                                        </p>
                                    </div>
                                </div>
                            </div>
                            <div className="git-pr-details">
                                <div><span>Branch</span><strong className="mono-small">{investigation?.patch_result?.git?.branch || investigation?.patch_result?.git?.base_branch || "main"}</strong></div>
                                <div><span>Base</span><strong className="mono-small">{investigation?.patch_result?.git?.base_branch || "main"}</strong></div>
                                <div><span>Commit</span><strong className="mono-small">{investigation?.patch_result?.git?.commit?.slice(0, 12) || "Applied"}</strong></div>
                                {fixFiles.length > 0 && (
                                    <div><span>Updated files</span><strong className="mono-small">{fixFiles.join(", ")}</strong></div>
                                )}
                                {project?.repositoryPath && (
                                    <div><span>Workspace</span><strong className="mono-small">{project.repositoryPath}</strong></div>
                                )}
                            </div>
                            {investigation?.patch_result?.git?.pull_request?.url && (
                                <a
                                    className="git-pr-link"
                                    href={investigation.patch_result.git.pull_request.url}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    <GitPullRequest size={16} />
                                    Open Pull Request
                                </a>
                            )}
                        </section>
                    )}

                    {validation && <ValidationCard validation={validation} />}
                </>
            )}

            {resolved && <section className="resolution-report">
                <div className="resolution-hero"><div className="resolution-mark"><CheckCircle2 size={28} /></div><div><span className="live-kicker">RESOLUTION REPORT</span><h2>Incident resolved successfully</h2><p>CodeGuard completed the investigation, human approval, source mutation and validation cycle.</p></div></div>
                <div className="resolution-grid">
                    <div><span>Incident</span><strong>#{data.id} · {data.title}</strong></div>
                    <div><span>Project</span><strong>{project?.name || data.projectName}</strong></div>
                    <div><span>Repository</span><strong className="mono-small">{project?.repositoryPath || "—"}</strong></div>
                    <div><span>Resolved at</span><strong>{data.resolvedAt ? new Date(data.resolvedAt).toLocaleString() : "—"}</strong></div>
                </div>
                <div className="resolution-summary"><div><CheckCircle2 size={16} /><span>Root cause identified</span></div><div><CheckCircle2 size={16} /><span>Patch approved by developer</span></div><div><CheckCircle2 size={16} /><span>Patch applied to repository</span></div><div><CheckCircle2 size={16} /><span>Validation completed</span></div></div>
                <div className="resolution-files">
                    <div className="resolution-file-title"><FolderOpen size={16} /> Changed files</div>
                    {fixFiles.length ? fixFiles.map((file) => (
                        <div className="resolution-file" key={file}><Code2 size={16} /><strong>{file}</strong><span>{project?.repositoryPath || "Repository"}</span></div>
                    )) : (
                        <div className="resolution-file"><Code2 size={16} /><strong>Source change recorded in patch result</strong><span>{project?.repositoryPath || "Repository"}</span></div>
                    )}
                </div>
                <div className="resolution-timing resolution-timing-detailed">
                    <div><span>AI investigation</span><strong>{formatDuration(investigationMs)}</strong><small>{formatPeriod(investigationRuntime?.started_at, investigationRuntime?.finished_at)}</small></div>
                    <div><span>Patch approval + apply</span><strong>{formatDuration(approvalMs)}</strong><small>{formatPeriod(approvalRuntime?.started_at, approvalRuntime?.finished_at)}</small></div>
                    <div><span>Validation Agent</span><strong>{formatDuration(validationMs)}</strong><small>{formatPeriod(validationRuntime?.started_at, validationRuntime?.finished_at)}</small></div>
                    <div><span>Total pipeline</span><strong>{formatDuration(totalMs)}</strong><small>Investigation + approval/apply/validation</small></div>
                </div>
                <div className="resolution-detail-grid">
                    <div><span>Investigation requests</span><strong>{investigationRuntime?.model_requests ?? 0} model · {investigationRuntime?.tool_requests ?? 0} tools · {investigationRuntime?.iterations ?? 0} iterations</strong></div>
                    <div><span>Fix Agent</span><strong>{formatDuration(fix?.agent_runtime?.duration_ms)} · {fix?.agent_runtime?.operations ?? 0} operation</strong></div>
                    <div><span>Validation</span><strong>{validation?.tests_run ?? 0} tests · {validation?.tests_passed ?? 0} passed · {validation?.tests_failed ?? 0} failed · {validation?.agent_runtime?.operations ?? 0} operation</strong></div>
                    <div><span>Changed files</span><strong className="mono-small">{fixFiles.length ? fixFiles.join(" · ") : "—"}</strong></div>
                </div>
                {!hasExecutionTelemetry && <div className="runtime-empty-note"><strong>Execution telemetry not recorded for this incident.</strong><span>Future investigations will persist agent timings, requests, inputs, outputs and validation details in the backend so they remain available after refresh.</span></div>}
            </section>}

            {history.length > 0 && (
                <section className="analysis-card" style={{ marginTop: "18px" }}>
                    <div className="section-card-header">
                        <div className="section-title-group">
                            <div className="section-icon"><Clock3 size={18} /></div>
                            <div>
                                <h3>Backend &amp; Worker Execution Flow</h3>
                                <p>Sanitized end-to-end backend lifecycle events (credentials &amp; secrets redacted)</p>
                            </div>
                        </div>
                        <span className="incident-count">{history.length} events</span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "12px" }}>
                        {history.map((item, idx) => {
                            const evType = String(item.eventType || "EVENT");
                            const isGood = ["RESOLVED", "PR_OPENED", "VALIDATION_PASSED", "PATCH_APPLIED", "PATCH_GENERATED"].includes(evType);
                            const isErr = evType.includes("FAILED") || evType.includes("REJECTED");
                            const badgeColor = isErr ? "#f87171" : isGood ? "#34d399" : "#38bdf8";
                            return (
                                <div
                                    key={item.id || idx}
                                    style={{
                                        display: "grid",
                                        gridTemplateColumns: "150px 180px minmax(0, 1fr)",
                                        gap: "12px",
                                        alignItems: "center",
                                        padding: "8px 12px",
                                        borderRadius: "8px",
                                        background: "rgba(15, 23, 42, 0.55)",
                                        border: "1px solid var(--line)",
                                        fontSize: "12px",
                                    }}
                                >
                                    <span style={{ color: "var(--faint)", fontFamily: '"JetBrains Mono", monospace', fontSize: "11px" }}>
                                        {item.createdAt ? new Date(item.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—"}
                                    </span>
                                    <span
                                        style={{
                                            fontSize: "10px",
                                            fontWeight: 800,
                                            fontFamily: '"JetBrains Mono", monospace',
                                            letterSpacing: "0.05em",
                                            color: badgeColor,
                                            background: `${badgeColor}18`,
                                            border: `1px solid ${badgeColor}40`,
                                            padding: "2px 8px",
                                            borderRadius: "6px",
                                            textAlign: "center",
                                            whiteSpace: "nowrap",
                                        }}
                                    >
                                        {evType}
                                    </span>
                                    <span style={{ color: "var(--text)", wordBreak: "break-word" }}>
                                        {item.details}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </section>
            )}

            {rejectOpen && (
                <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
                    if (event.target === event.currentTarget && !rejecting) setRejectOpen(false);
                }}>
                    <div className="reject-modal" role="dialog" aria-modal="true" aria-labelledby="reject-patch-title">
                        <div className="reject-modal-header">
                            <div>
                                <span className="live-kicker">PATCH REVIEW &amp; GUIDANCE</span>
                                <h2 id="reject-patch-title">Reject &amp; Guide AI Retry</h2>
                                <p>Describe what is wrong or tell CodeGuard the exact approach, file, or behavior to use in the next investigation.</p>
                            </div>
                            <button className="icon-button" onClick={() => setRejectOpen(false)} disabled={rejecting} aria-label="Close">
                                <X size={18} />
                            </button>
                        </div>
                        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "10px" }}>
                            {[
                                "The bug is in a different file/service: ",
                                "Keep the source fix, but fix the regression test to follow the project's real API/transitions: ",
                                "Implement this using: ",
                            ].map((starter) => (
                                <button
                                    key={starter}
                                    type="button"
                                    className="secondary-button"
                                    style={{ fontSize: "11px", padding: "4px 10px" }}
                                    onClick={() => setRejectFeedback((prev) => (prev.trim() ? `${prev.trim()}\n${starter}` : starter))}
                                >
                                    + {starter.replace(/: $/, "")}
                                </button>
                            ))}
                        </div>
                        <textarea
                            className="reject-feedback"
                            value={rejectFeedback}
                            onChange={(event) => setRejectFeedback(event.target.value)}
                            placeholder="Example: Do not call transition('REFUNDED') directly from CONFIRMED. Move the order through PROCESSING -> SHIPPED -> DELIVERED -> RETURN_REQUESTED -> REFUNDED first, or inspect src/services/orderService.js."
                            maxLength={5000}
                            autoFocus
                        />
                        <div className="reject-modal-footer">
                            <span>{rejectFeedback.length}/5000</span>
                            <div>
                                <button className="secondary-button" onClick={() => setRejectOpen(false)} disabled={rejecting}>Cancel</button>
                                <button className="reject-button" onClick={handleRejectPatch} disabled={rejecting || !rejectFeedback.trim()}>
                                    {rejecting ? "Retrying AI..." : "Reject & Retry AI"}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <details className="audit-details">
                <summary><Clock3 size={15} /> Audit trail <span>{history.length} recorded events</span></summary>
                <div className="history-list compact-history">{latestHistory.map((item) => <div className="history-item" key={item.id}><div className="history-icon"><Clock3 size={14} /></div><div className="history-body"><strong>{item.action.replaceAll("_", " ")}</strong><p>{item.details}</p></div><time>{new Date(item.createdAt).toLocaleString()}</time></div>)}</div>
            </details>
        </div>
    );
}

export default IncidentDetails;
