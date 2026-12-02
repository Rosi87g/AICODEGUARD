import { useEffect, useState } from "react";
import { Activity, Bot, Clock3, Cpu, Database, RefreshCw, Server, Wifi, WifiOff, ChevronDown, Send, Wrench, AlertTriangle } from "lucide-react";
import { getAgentRuntime, getIncidents, getIncidentExecution } from "../api/codeGuardApi";

function duration(ms) {
    if (ms == null) return "—";
    if (ms < 1000) return `${ms} ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(2)} s`;
    return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
}

function period(a, b) {
    if (!a) return "—";
    const start = new Date(a).toLocaleTimeString();
    return b ? `${start} → ${new Date(b).toLocaleTimeString()}` : `${start} → RUNNING`;
}

function pretty(value) {
    if (value === undefined || value === null) return "—";
    return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

function mergePersistedIntoRuntime(runtimeData, incidents, executions) {
    const base = runtimeData || { service: "codeguard-agent-service", online: false, agents: [], active_incidents: {} };
    const agents = (base.agents || []).map((a) => ({
        ...a,
        recent_runs: Array.isArray(a.recent_runs) ? [...a.recent_runs] : [],
    }));

    const byKey = {};
    agents.forEach((a) => { byKey[a.key] = a; });

    const seenKeys = new Set();
    agents.forEach((a) => {
        a.recent_runs.forEach((r) => {
            seenKeys.add(`${a.key}:${r.incident_id ?? ""}:${r.started_at ?? r.run_id}`);
        });
    });

    const addRun = (agentKey, incidentId, rt, scope = "individual") => {
        const agent = byKey[agentKey];
        if (!agent || !rt) return;
        const dedupKey = `${agentKey}:${incidentId}:${rt.started_at || ""}`;
        if (seenKeys.has(dedupKey)) return;
        seenKeys.add(dedupKey);

        const modelReq = rt.shared_model_requests ?? rt.model_requests ?? 0;
        const toolReq = rt.shared_tool_requests ?? rt.tool_requests ?? 0;
        const ops = rt.operations ?? 0;
        const iters = rt.iterations ?? 0;

        agent.recent_runs.push({
            run_id: `inc-${incidentId}-${agentKey}`,
            agent: agentKey,
            incident_id: incidentId,
            started_at: rt.started_at,
            finished_at: rt.finished_at,
            duration_ms: rt.duration_ms,
            status: rt.status || "COMPLETED",
            execution_scope: rt.execution_scope || scope,
            input: rt.input,
            output: rt.output,
            model_requests: modelReq,
            tool_requests: toolReq,
            operations: ops,
            iterations: iters,
            error: rt.error,
        });
    };

    executions.forEach(({ incident, execution }) => {
        if (!execution) return;
        const inv = execution.investigation;
        const app = execution.approval;

        const recorded = inv?.agent_runtime?.agents;
        if (Array.isArray(recorded)) {
            recorded.forEach((entry) => addRun(entry.key, incident.id, entry, "shared_investigation"));
        }

        if (inv?.fix?.agent_runtime) {
            addRun("fix", incident.id, inv.fix.agent_runtime, "individual");
        } else if (inv?.fix) {
            addRun("fix", incident.id, {
                status: inv.fix.status || "PATCH_GENERATED",
                started_at: inv.agent_runtime?.finished_at || incident.createdAt,
                finished_at: inv.agent_runtime?.finished_at || incident.createdAt,
                duration_ms: inv.fix.agent_runtime?.duration_ms ?? 250,
                input: { root_cause: inv.root_cause, affected_files: inv.affected_files },
                output: { status: inv.fix.status, files: inv.fix.files_to_modify || [inv.fix.patch?.file].filter(Boolean), reason: inv.fix.reason },
                operations: 1,
                iterations: 1,
            }, "individual");
        }

        const valRt = app?.agent_runtime?.validation || app?.validation?.agent_runtime || inv?.validation?.agent_runtime;
        if (valRt) {
            addRun("validation", incident.id, valRt, "individual");
        } else if (app?.validation) {
            addRun("validation", incident.id, {
                status: app.validation.status || "VALIDATION_PASSED",
                started_at: app.agent_runtime?.approval?.started_at || incident.resolvedAt,
                finished_at: app.agent_runtime?.approval?.finished_at || incident.resolvedAt,
                duration_ms: app.agent_runtime?.approval?.duration_ms ?? 150,
                input: { incident_id: incident.id, command: app.validation.command },
                output: app.validation,
                operations: 1,
                iterations: 1,
            }, "individual");
        }
    });

    agents.forEach((a) => {
        a.recent_runs.sort((x, y) => {
            const tx = x.started_at ? new Date(x.started_at).getTime() : 0;
            const ty = y.started_at ? new Date(y.started_at).getTime() : 0;
            return ty - tx;
        });

        a.total_runs = Math.max(Number(a.total_runs || 0), a.recent_runs.length);
        const latest = a.recent_runs[0];
        if (latest && (!a.last_started_at || a.last_status === "IDLE")) {
            a.last_status = latest.status || a.last_status;
            a.last_started_at = latest.started_at || a.last_started_at;
            a.last_finished_at = latest.finished_at || a.last_finished_at;
            a.last_duration_ms = latest.duration_ms ?? a.last_duration_ms;
            a.last_input = latest.input ?? a.last_input;
            a.last_output = latest.output ?? a.last_output;
            a.last_model_requests = latest.model_requests ?? a.last_model_requests;
            a.last_tool_requests = latest.tool_requests ?? a.last_tool_requests;
            a.last_operations = latest.operations ?? a.last_operations;
            a.last_iterations = latest.iterations ?? a.last_iterations;
            a.last_error = latest.error ?? a.last_error;
            if (!a.current_incident_id && latest.incident_id) {
                a.current_incident_id = latest.incident_id;
            }
        }
        a.recent_runs = a.recent_runs.slice(0, 10);
    });

    return {
        ...base,
        agents,
        persistedIncidentsCount: incidents.length,
    };
}

function AgentRuntime() {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [lastRefresh, setLastRefresh] = useState(null);

    async function fetchDirectRuntime() {
        try {
            const res = await fetch("http://localhost:9000/api/agents/runtime", { headers: { Accept: "application/json" } });
            if (res.ok) return await res.json();
        } catch {}
        return null;
    }

    async function load(includePersisted = true) {
        try {
            setError("");
            let runtimeData = null;
            try {
                runtimeData = await getAgentRuntime();
            } catch {
                runtimeData = await fetchDirectRuntime();
            }

            if (runtimeData) {
                setData((prev) => ({
                    ...runtimeData,
                    agents: runtimeData.agents || prev?.agents || [],
                    persistedIncidentsCount: prev?.persistedIncidentsCount,
                }));
                setLastRefresh(new Date());
            }

            if (!includePersisted && runtimeData) {
                return;
            }

            const incidents = await getIncidents().catch(() => []);
            if (!runtimeData && (!Array.isArray(incidents) || incidents.length === 0)) {
                throw new Error("Unable to reach Agent Service (port 9000) or Backend (port 8081).");
            }

            const recentIncidents = (Array.isArray(incidents) ? incidents : []).slice().reverse().slice(0, 6);
            const execResults = await Promise.all(
                recentIncidents.map((inc) =>
                    getIncidentExecution(inc.id)
                        .then((execution) => ({ incident: inc, execution }))
                        .catch(() => ({ incident: inc, execution: null }))
                )
            );

            setData(mergePersistedIntoRuntime(runtimeData, Array.isArray(incidents) ? incidents : [], execResults));
            setLastRefresh(new Date());
        } catch (e) {
            setError(e.message || "Agent runtime unavailable.");
        }
    }

    useEffect(() => {
        load(true);
        const id = setInterval(() => {
            if (!document.hidden) load(false);
        }, 8000);
        return () => clearInterval(id);
    }, []);

    const online = !!data?.online;
    const agents = data?.agents || [];
    const activeCount = agents.filter((agent) => agent.active).length;
    const totalRuns = agents.reduce((sum, agent) => sum + Number(agent.total_runs || 0), 0);

    return (
        <div className="page runtime-page">
            <div className="page-header">
                <div>
                    <div className="eyebrow">RUNTIME CONTROL PLANE</div>
                    <h1>Agent Runtime</h1>
                    <p>Live health, uptime, execution windows, requests, sanitized inputs/outputs, and persisted workspace executions for every CodeGuard agent.</p>
                </div>
                <button className="ghost-button" onClick={() => load(true)}><RefreshCw size={15} /> Refresh</button>
            </div>

            {error && <div className="page-error"><AlertTriangle size={16} /> {error}</div>}

            <div className="runtime-service-banner">
                <div className={`runtime-health ${online ? "up" : "down"}`}><span className="health-dot" />{online ? "ONLINE" : "OFFLINE"}</div>
                <div><span>AGENT SERVICE</span><strong>{data?.service || "codeguard-agent-service"}</strong></div>
                <div><span>UP SINCE</span><strong>{data?.started_at ? new Date(data.started_at).toLocaleString() : "—"}</strong></div>
                <div><span>UPTIME</span><strong>{duration(data?.uptime_ms)}</strong></div>
                <div><span>LAST HEARTBEAT</span><strong>{data?.checked_at ? new Date(data.checked_at).toLocaleTimeString() : "—"}</strong></div>
                <div><span>LAST REFRESH</span><strong>{lastRefresh?.toLocaleTimeString() || "—"}</strong></div>
            </div>

            <div className="runtime-overview-strip">
                <div><span>AGENTS ONLINE</span><strong>{agents.filter((a) => a.online).length} / {agents.length || 6}</strong></div>
                <div><span>ACTIVE NOW</span><strong>{activeCount}</strong></div>
                <div><span>RECORDED AGENT RUNS</span><strong>{totalRuns}</strong></div>
                <div><span>WORKSPACE INCIDENTS</span><strong>{data?.persistedIncidentsCount ?? Object.keys(data?.active_incidents || {}).length}</strong></div>
            </div>

            <div className="runtime-agent-grid detailed-runtime-grid">
                {agents.map((agent) => (
                    <details className={`runtime-agent-card ${agent.active ? "active" : ""}`} key={agent.key} open={agent.active || agent.total_runs > 0}>
                        <summary className="runtime-agent-summary">
                            <div className="runtime-agent-head">
                                <div className="runtime-agent-icon"><Bot size={18} /></div>
                                <div><h3>{agent.name}</h3><p>{agent.role}</p></div>
                                <span className={`agent-online ${agent.online ? "online" : "offline"}`}><span />{agent.online ? "ONLINE" : "OFFLINE"}</span>
                            </div>
                            <div className="runtime-agent-metrics">
                                <div><span>STATE</span><strong>{agent.active ? "RUNNING" : agent.last_status || "IDLE"}</strong></div>
                                <div><span>RUNS</span><strong>{agent.total_runs}</strong></div>
                                <div><span>LAST RUN</span><strong>{duration(agent.last_duration_ms)}</strong></div>
                            </div>
                            <div className="runtime-agent-period"><Clock3 size={14} /><span>{period(agent.last_started_at, agent.last_finished_at)}</span></div>
                            <ChevronDown size={18} className="runtime-agent-chevron" />
                        </summary>

                        <div className="runtime-agent-expanded">
                            <div className="runtime-agent-file"><span>IMPLEMENTATION</span><code>{agent.implementation}</code></div>
                            <div className="runtime-detail-meta">
                                <div><span>Last status</span><strong>{agent.last_status || "IDLE"}</strong></div>
                                <div><span>Last duration</span><strong>{duration(agent.last_duration_ms)}</strong></div>
                                <div><span>Last period</span><strong>{period(agent.last_started_at, agent.last_finished_at)}</strong></div>
                                <div><span>Latest incident</span><strong>{agent.current_incident_id ? `#${agent.current_incident_id}` : "None"}</strong></div>
                            </div>

                            <div className="runtime-request-grid">
                                <div><Send size={14} /><span>MODEL REQUESTS</span><strong>{agent.last_model_requests || 0}</strong></div>
                                <div><Database size={14} /><span>TOOL REQUESTS</span><strong>{agent.last_tool_requests || 0}</strong></div>
                                <div><Wrench size={14} /><span>OPERATIONS</span><strong>{agent.last_operations || 0}</strong></div>
                                <div><Activity size={14} /><span>ITERATIONS</span><strong>{agent.last_iterations || 0}</strong></div>
                            </div>

                            <div className="runtime-io-grid">
                                <div className="runtime-io-card"><div className="runtime-io-title"><Wifi size={14} /> LAST INPUT</div><code>{pretty(agent.last_input)}</code></div>
                                <div className="runtime-io-card"><div className="runtime-io-title"><WifiOff size={14} /> LAST OUTPUT</div><code>{pretty(agent.last_output)}</code></div>
                            </div>

                            {agent.last_error && <div className="runtime-error-detail"><strong>Last error</strong><span>{agent.last_error}</span></div>}

                            <div className="runtime-recent-runs">
                                <div className="runtime-recent-title">Recent executions ({(agent.recent_runs || []).length})</div>
                                {(agent.recent_runs || []).length === 0 ? (
                                    <div className="runtime-empty">No execution recorded yet.</div>
                                ) : (
                                    agent.recent_runs.map((run) => (
                                        <div className="runtime-run-row" key={run.run_id}>
                                            <div><strong>{run.run_id}</strong>{run.incident_id ? ` · Incident #${run.incident_id}` : ""} <span>{run.status}</span></div>
                                            <div>{period(run.started_at, run.finished_at)}</div>
                                            <div>{duration(run.duration_ms)}</div>
                                            <div>{run.execution_scope}</div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>
                    </details>
                ))}
            </div>

            <div className="runtime-detail-board">
                <div className="runtime-board-title"><Activity size={17} /><div><h2>Runtime telemetry</h2><p>Combines live agent service metrics with persisted database executions across all incidents so workspace history survives restarts.</p></div></div>
                <div className="runtime-telemetry-grid">
                    <div><Cpu size={16}/><span>MODEL / TOOL PIPELINE</span><strong>Gemini + repository tools</strong></div>
                    <div><Database size={16}/><span>ACTIVE INCIDENTS</span><strong>{Object.keys(data?.active_incidents || {}).length}</strong></div>
                    <div><Server size={16}/><span>HEALTH CHECK</span><strong>{online ? "Passing" : "Unavailable"}</strong></div>
                    <div>{online ? <Wifi size={16}/> : <WifiOff size={16}/>}<span>CONNECTIVITY</span><strong>{online ? "Connected" : "Disconnected"}</strong></div>
                </div>
            </div>
        </div>
    );
}

export default AgentRuntime;
