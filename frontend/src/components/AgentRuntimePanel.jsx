import { ChevronDown, Clock3, Code2, FileSearch, GitBranch, Search, ShieldCheck, TestTube2, ArrowUpRight, ArrowDownLeft, Send, Wrench, Activity } from "lucide-react";

const AGENTS = [
    { key: "incident", name: "Incident Agent", role: "Context & ticket triage", file: "agents/incident_agent.py", icon: Search },
    { key: "code", name: "Code Agent", role: "Repository inspection", file: "agents/code_agent.py", icon: Code2 },
    { key: "log", name: "Log Agent", role: "Runtime evidence", file: "agents/log_agent.py", icon: FileSearch },
    { key: "root", name: "Root Cause Agent", role: "Failure diagnosis", file: "agents/root_cause_agent.py", icon: GitBranch },
    { key: "fix", name: "Fix Agent", role: "Minimal patch generation", file: "agents/fix_agent.py", icon: ShieldCheck },
    { key: "validation", name: "Validation Agent", role: "Build & verification", file: "agents/validation_agent.py", icon: TestTube2 },
];

function formatDuration(ms) {
    if (ms === undefined || ms === null || Number.isNaN(Number(ms))) return "—";
    const value = Number(ms);
    if (value < 1000) return `${value} ms`;
    if (value < 60000) return `${(value / 1000).toFixed(2)} s`;
    return `${Math.floor(value / 60000)}m ${Math.floor((value % 60000) / 1000)}s`;
}

function formatPeriod(start, end) {
    if (!start && !end) return "Runtime period unavailable";
    const fmt = (value) => {
        if (!value) return "—";
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? "—" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    };
    return `${fmt(start)} → ${fmt(end)}`;
}

function pretty(value) {
    if (value === undefined || value === null) return "—";
    if (typeof value === "string") return value;
    return JSON.stringify(value, null, 2);
}

function RuntimeRow({ label, value, mono = false }) {
    return <div className="agent-runtime-row"><span>{label}</span><strong className={mono ? "mono-runtime" : ""}>{value ?? "—"}</strong></div>;
}

function AgentRuntimePanel({ investigation, approvalRuntime }) {
    const shared = investigation?.agent_runtime || null;
    const recorded = Array.isArray(shared?.agents) ? shared.agents : [];
    const fix = investigation?.fix?.agent_runtime || null;
    const validation = investigation?.validation?.agent_runtime || approvalRuntime?.validation || null;

    const runtimeMap = {
        incident: recorded.find((item) => item.key === "incident"),
        code: recorded.find((item) => item.key === "code"),
        log: recorded.find((item) => item.key === "log"),
        root: recorded.find((item) => item.key === "root"),
        fix,
        validation,
    };

    const totalModel = Number(shared?.model_requests || 0) + Number(fix?.model_requests || 0) + Number(validation?.model_requests || 0);
    const totalTools = Number(shared?.tool_requests || 0) + Number(fix?.tool_requests || 0) + Number(validation?.tool_requests || 0);
    const totalOperations = Number(fix?.operations || 0) + Number(validation?.operations || 0);

    return (
        <section className="agent-runtime-panel">
            <div className="agent-runtime-heading">
                <div>
                    <span className="live-kicker">AGENT RUNTIME</span>
                    <h3>Execution details</h3>
                    <p>Real execution windows, inputs, outputs, requests and validation activity for this incident.</p>
                </div>
                <div className="agent-runtime-summary">
                    <div><span>Agents</span><strong>6</strong></div>
                    <div><span>Model</span><strong>{totalModel}</strong></div>
                    <div><span>Tools</span><strong>{totalTools}</strong></div>
                    <div><span>Ops</span><strong>{totalOperations}</strong></div>
                </div>
            </div>

            <div className="agent-runtime-list">
                {AGENTS.map((agent, index) => {
                    const Icon = agent.icon;
                    const runtime = runtimeMap[agent.key];
                    const isShared = runtime?.execution_scope === "shared_investigation";
                    const status = runtime?.status || "WAITING";
                    const modelRequests = isShared ? runtime?.shared_model_requests : runtime?.model_requests;
                    const toolRequests = isShared ? runtime?.shared_tool_requests : runtime?.tool_requests;
                    const operations = runtime?.operations ?? 0;
                    const iterations = runtime?.iterations ?? 0;

                    return (
                        <details className="agent-runtime-item" key={agent.key} open={index === 0}>
                            <summary>
                                <div className="agent-runtime-icon"><Icon size={17} /></div>
                                <div className="agent-runtime-main">
                                    <div className="agent-runtime-name">
                                        <strong>{agent.name}</strong>
                                        <span className={`runtime-status ${status === "COMPLETED" || status === "VALIDATION_PASSED" ? "ok" : status === "RUNNING" ? "running" : ""}`}>{status}</span>
                                    </div>
                                    <span>{agent.role}</span>
                                </div>
                                <div className="agent-runtime-top-metrics">
                                    <div><small>RUN TIME</small><b>{formatDuration(runtime?.duration_ms)}</b></div>
                                    <div><small>PERIOD</small><b>{formatPeriod(runtime?.started_at, runtime?.finished_at)}</b></div>
                                </div>
                                <ChevronDown className="agent-runtime-chevron" size={18} />
                            </summary>

                            <div className="agent-runtime-detail">
                                <div className="runtime-detail-meta">
                                    <div><span>Implementation</span><strong className="mono-runtime">{runtime?.implementation || agent.file}</strong></div>
                                    <div><span>Execution scope</span><strong>{isShared ? "Shared investigation session" : "Individual execution"}</strong></div>
                                    <div><span>Status</span><strong>{status}</strong></div>
                                    <div><span>Period</span><strong>{formatPeriod(runtime?.started_at, runtime?.finished_at)}</strong></div>
                                </div>

                                <div className="runtime-io-grid">
                                    <div className="runtime-io-card">
                                        <div className="runtime-io-title"><ArrowDownLeft size={15} /> INPUT</div>
                                        <code>{pretty(runtime?.input)}</code>
                                    </div>
                                    <div className="runtime-io-card">
                                        <div className="runtime-io-title output"><ArrowUpRight size={15} /> OUTPUT</div>
                                        <code>{pretty(runtime?.output)}</code>
                                    </div>
                                </div>

                                <div className="runtime-request-grid">
                                    <div><Send size={14} /><span>MODEL REQUESTS</span><strong>{modelRequests ?? 0}</strong></div>
                                    <div><FileSearch size={14} /><span>TOOL REQUESTS</span><strong>{toolRequests ?? 0}</strong></div>
                                    <div><Wrench size={14} /><span>OPERATIONS</span><strong>{operations}</strong></div>
                                    <div><Activity size={14} /><span>ITERATIONS</span><strong>{iterations}</strong></div>
                                </div>

                                {isShared && (
                                    <div className="runtime-note">
                                        <strong>Shared investigation session</strong>
                                        <span>CodeGuard currently executes Incident, Code, Log and Root Cause roles through one real InvestigatorAgent session. The timing and request counts above are the actual shared session telemetry; role-specific inputs and outputs are separated without inventing independent timings.</span>
                                    </div>
                                )}

                                {runtime?.error && <div className="runtime-error-detail"><strong>Last error</strong><span>{runtime.error}</span></div>}
                            </div>
                        </details>
                    );
                })}
            </div>
        </section>
    );
}

export default AgentRuntimePanel;
