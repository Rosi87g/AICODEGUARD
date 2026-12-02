import { CheckCircle2, Code2, FileSearch, GitBranch, Search, ShieldCheck, TestTube2 } from "lucide-react";

const AGENTS = [
    { key: "incident", name: "Incident Agent", role: "Context & ticket triage", icon: Search },
    { key: "code", name: "Code Agent", role: "Repository inspection", icon: Code2 },
    { key: "log", name: "Log Agent", role: "Runtime evidence", icon: FileSearch },
    { key: "root", name: "Root Cause Agent", role: "Failure diagnosis", icon: GitBranch },
    { key: "fix", name: "Fix Agent", role: "Minimal patch generation", icon: ShieldCheck },
    { key: "validation", name: "Validation Agent", role: "Build & verification", icon: TestTube2 },
];

function AgentTimeline({ investigation, running = false, incidentStatus = "" }) {
    const invDetails =
        investigation?.investigation && typeof investigation.investigation === "object"
            ? investigation.investigation
            : investigation;
    const recorded = Array.isArray(invDetails?.agent_runtime?.agents)
        ? invDetails.agent_runtime.agents
        : (Array.isArray(investigation?.agent_runtime?.agents) ? investigation.agent_runtime.agents : []);
    const recordedDone = (key) =>
        recorded.some((item) => item.key === key && ["COMPLETED", "VALIDATION_PASSED"].includes(item.status));

    const postInvestigation = [
        "ROOT_CAUSE_IDENTIFIED",
        "PATCH_GENERATED",
        "AWAITING_APPROVAL",
        "PATCH_FAILED",
        "VALIDATION_FAILED",
        "RESOLVED",
        "PR_OPENED",
    ].includes(incidentStatus);

    const fixDone = Boolean(
        investigation?.fix?.status === "PATCH_GENERATED" ||
        investigation?.fix?.patch ||
        (Array.isArray(investigation?.fix?.patches) && investigation.fix.patches.length > 0) ||
        investigation?.fix?.agent_runtime?.status === "PATCH_GENERATED" ||
        incidentStatus === "RESOLVED" ||
        incidentStatus === "PR_OPENED"
    );

    const validationDone = Boolean(
        incidentStatus === "RESOLVED" ||
        incidentStatus === "PR_OPENED" ||
        investigation?.validation?.status === "VALIDATION_PASSED"
    );

    const rootCauseText = typeof invDetails?.root_cause === "string"
        ? invDetails.root_cause
        : (invDetails?.root_cause?.root_cause || (typeof investigation?.root_cause === "string" ? investigation.root_cause : investigation?.root_cause?.root_cause));

    const completed = {
        incident: Boolean(investigation || postInvestigation),
        code: Boolean(invDetails?.code_analysis || investigation?.code_analysis || recordedDone("code") || invDetails?.affected_files?.length || investigation?.affected_files?.length || postInvestigation),
        log: Boolean(invDetails?.log_analysis || investigation?.log_analysis || recordedDone("log") || invDetails?.evidence?.length || investigation?.evidence?.length || postInvestigation),
        root: Boolean(rootCauseText || recordedDone("root") || postInvestigation),
        fix: fixDone,
        validation: validationDone,
    };

    const validationFailed =
        !validationDone &&
        (incidentStatus === "VALIDATION_FAILED" || investigation?.validation?.status === "VALIDATION_FAILED");

    return (
        <div className="agent-flow-wrap">
            <div className="agent-flow-header">
                <div><span className="live-kicker">AGENT GRAPH</span><h3>Autonomous investigation pipeline</h3></div>
                {running && <div className="running-chip"><span /> EXECUTING</div>}
            </div>
            <div className="agent-flow">
                {AGENTS.map((agent, index) => {
                    const Icon = agent.icon;
                    const done = completed[agent.key];
                    const failed = agent.key === "validation" && validationFailed;
                    const active = !failed && running && !done && (index === 0 || completed[AGENTS[index - 1].key]);
                    return (
                        <div className="agent-node-wrap" key={agent.key}>
                            <div className={`agent-node ${done ? "done" : ""} ${active ? "active" : ""}`}>
                                <div className="agent-node-icon"><Icon size={17} /></div>
                                <div className="agent-node-copy"><strong>{agent.name}</strong><span>{agent.role}</span></div>
                                <div className="agent-node-state">{done ? <CheckCircle2 size={15} /> : failed ? "FAILED" : active ? <span className="mini-spinner" /> : "WAIT"}</div>
                            </div>
                            {index < AGENTS.length - 1 && <div className={`agent-connector ${done ? "done" : ""}`}><span /></div>}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

export default AgentTimeline;
