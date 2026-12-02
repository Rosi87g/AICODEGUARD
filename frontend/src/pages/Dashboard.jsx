import React, { useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Clock3,
  ShieldAlert,
  Ticket,
  PlayCircle,
  ArrowRight,
  GitBranch,
  Timer,
  Zap,
  FolderGit2,
  RefreshCw,
  ChevronDown,
  ChevronUp
} from "lucide-react";
import {
  getIncidents,
  getMyTickets,
  getAllTickets,
  getProjects,
  createIncidentFromTicket,
  investigateIncident
} from "../api/codeGuardApi";
import StatCard from "../components/StatCard";
import IncidentCard from "../components/IncidentCard";
import LaunchInvestigationModal from "../components/LaunchInvestigationModal";

function formatDurationFromMs(start, end) {
  if (!start) return "—";
  const s = new Date(start).getTime();
  const e = end ? new Date(end).getTime() : Date.now();
  const diffSec = Math.max(0, Math.floor((e - s) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins < 60) return `${mins}m ${secs}s`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hours}h ${remMins}m`;
}

export default function Dashboard({ onOpenIncident, onViewAllIncidents }) {
  const [incidents, setIncidents] = useState([]);
  const [assignedTickets, setAssignedTickets] = useState([]);
  const [projectsMap, setProjectsMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAllIncidents, setShowAllIncidents] = useState(false);
  const [configuringTicket, setConfiguringTicket] = useState(null);

  async function loadData(isManual = false) {
    if (isManual) setRefreshing(true);
    try {
      const [incidentsData, myTicketsRes, projectsRes] = await Promise.allSettled([
        getIncidents(),
        getMyTickets(),
        getProjects(),
      ]);

      const loadedIncidents = incidentsData.status === "fulfilled" ? (incidentsData.value || []) : [];
      if (incidentsData.status === "fulfilled") {
        setIncidents(loadedIncidents);
      }
      const incMap = {};
      loadedIncidents.forEach((inc) => { incMap[inc.id] = inc; });

      if (projectsRes.status === "fulfilled" && Array.isArray(projectsRes.value)) {
        const map = {};
        projectsRes.value.forEach((p) => { map[p.id] = p; });
        setProjectsMap(map);
      }

      const myT = myTicketsRes.status === "fulfilled" && Array.isArray(myTicketsRes.value) ? myTicketsRes.value : [];
      let relevant = myT;
      if (myT.length === 0) {
        try {
          const allT = await getAllTickets();
          if (Array.isArray(allT)) relevant = allT;
        } catch {}
      }

      // Show assigned tickets awaiting resolution (also exclude tickets whose linked incident is already resolved)
      setAssignedTickets(relevant.filter((t) => {
        if (t.status === "RESOLVED") return false;
        const linked = t.incidentId ? incMap[t.incidentId] : null;
        if (linked && (linked.status === "RESOLVED" || linked.status === "PR_OPENED")) return false;
        return true;
      }));
    } catch (error) {
      console.error("Failed to load dashboard data:", error);
    } finally {
      setLoading(false);
      if (isManual) setRefreshing(false);
    }
  }

  useEffect(() => {
    loadData();
    const timer = setInterval(() => {
      if (!document.hidden) loadData();
    }, 10000);
    return () => clearInterval(timer);
  }, []);

  async function handleStartTicket(ticket) {
    setStartingTicketId(ticket.id);
    try {
      const res = await createIncidentFromTicket(ticket.id);
      if (res.incidentId) {
        try {
          await investigateIncident(res.incidentId);
        } catch (ignored) {}
        if (onOpenIncident) {
          onOpenIncident({ id: res.incidentId, title: res.title });
        }
      }
      await loadData();
    } catch (e) {
      alert("Failed to start AI investigation: " + e.message);
    } finally {
      setStartingTicketId(null);
    }
  }

  const resolved = incidents.filter((i) => i.status === "RESOLVED").length;
  const investigating = incidents.filter(
    (i) => i.status === "INVESTIGATING" || i.status === "ROOT_CAUSE_IDENTIFIED"
  ).length;
  const successRate = incidents.length > 0 ? Math.round((resolved / incidents.length) * 100) : 0;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="eyebrow">ENGINEERING OPERATIONS</div>
          <h1>AI Incident Resolution Dashboard</h1>
          <p>
            Monitor live software issues, assigned HR tickets, and autonomous multi-agent remediation pipelines.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div className="live-pill">
            <span />
            LIVE MONITORING
          </div>
          <button
            className="secondary-button"
            onClick={() => loadData(true)}
            disabled={loading || refreshing}
          >
            <RefreshCw size={15} className={loading || refreshing ? "spin" : ""} />
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      <div className="stats-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
        <StatCard
          label="TOTAL INCIDENTS"
          value={incidents.length}
          description="All recorded incidents"
          icon={ShieldAlert}
        />

        <StatCard
          label="ASSIGNED TICKETS"
          value={assignedTickets.length}
          description="Awaiting AI remediation"
          icon={Ticket}
          variant={assignedTickets.length > 0 ? "blue" : undefined}
        />

        <StatCard
          label="INVESTIGATING"
          value={investigating}
          description="Currently being analyzed"
          icon={Activity}
          variant="blue"
        />

        <StatCard
          label="RESOLVED"
          value={resolved}
          description="Successfully validated"
          icon={CheckCircle2}
          variant="green"
        />

        <StatCard
          label="SUCCESS RATE"
          value={`${successRate}%`}
          description="Validated resolutions"
          icon={Clock3}
          variant="purple"
        />
      </div>

      {/* ASSIGNED TICKETS SECTION (Directly visible on Dashboard!) */}
      {assignedTickets.length > 0 && (
        <div style={{ marginBottom: "32px" }}>
          <div className="section-header" style={{ marginBottom: "14px" }}>
            <div>
              <h2 style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <Ticket size={20} color="#38bdf8" /> Action Required: Assigned Tickets ({assignedTickets.length})
              </h2>
              <p>Tickets triaged by CodeGuard HR ready for autonomous multi-agent analysis.</p>
            </div>
            <span className="incident-count" style={{ background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8", border: "1px solid rgba(56, 189, 248, 0.3)" }}>
              {assignedTickets.length} Assigned
            </span>
          </div>

          <div style={{ display: "grid", gap: "12px" }}>
            {assignedTickets.map((t) => (
              <div
                key={t.id}
                style={{
                  background: "var(--surface-2, #0d131d)",
                  border: "1px solid rgba(56, 189, 248, 0.25)",
                  borderRadius: "14px",
                  padding: "18px 22px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "14px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                      <span className="ticket-num-badge">{t.ticketNumber}</span>
                      <span style={{ fontSize: "11px", fontWeight: 700, padding: "2px 8px", borderRadius: "12px", background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8" }}>
                        {t.projectName || "Delivered Project"}
                      </span>
                      <span style={{ fontSize: "11px", fontWeight: 700, padding: "2px 8px", borderRadius: "12px", background: "rgba(245, 158, 11, 0.15)", color: "#f59e0b" }}>
                        {t.priority || "HIGH"}
                      </span>
                      <span style={{ fontSize: "11px", color: "var(--muted, #94a3b8)" }}>
                        Assigned to: <strong>{t.assigneeName || "You"}</strong>
                      </span>
                    </div>
                    <h3 style={{ fontSize: "16px", fontWeight: 700, color: "var(--text, #fff)", margin: "4px 0" }}>
                      {t.title}
                    </h3>
                    <p style={{ fontSize: "12px", color: "var(--muted, #94a3b8)", margin: "0 0 8px 0", maxWidth: "780px" }}>
                      {t.description}
                    </p>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "11px", flexWrap: "wrap" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: "#38bdf8", background: "rgba(56, 189, 248, 0.08)", padding: "3px 8px", borderRadius: "6px", border: "1px solid rgba(56, 189, 248, 0.2)" }}>
                        <FolderGit2 size={12} /> Target Project: <strong>{t.projectName || "Delivered Project"}</strong>
                      </span>
                      {(() => {
                        const proj = projectsMap[t.projectId];
                        const hasCode = Boolean(proj?.repositoryPath || (proj?.gitRepositoryUrl && !proj.gitRepositoryUrl.startsWith("file://null")));
                        return hasCode ? (
                          <span style={{ color: "#10b981", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                            <CheckCircle2 size={12} /> Codebase: <code style={{ fontSize: "11px" }}>{proj.repositoryPath || proj.gitRepositoryUrl}</code>
                          </span>
                        ) : (
                          <span style={{ color: "#f59e0b", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                            <ShieldAlert size={12} /> Codebase Required — Click Configure to select folder, upload ZIP, or paste code
                          </span>
                        );
                      })()}
                    </div>
                  </div>

                  <div>
                    {t.incidentId ? (() => {
                      const linked = incidents.find((i) => i.id === t.incidentId);
                      const incStatus = linked?.status || "INVESTIGATING";
                      const label =
                        incStatus === "INVESTIGATING"
                          ? "Watch Live AI Agents"
                          : (incStatus === "AWAITING_APPROVAL" || incStatus === "ROOT_CAUSE_IDENTIFIED" || incStatus === "PATCH_GENERATED")
                            ? "Review & Approve Patch"
                            : (incStatus === "PATCH_FAILED" || incStatus === "VALIDATION_FAILED")
                              ? "Retry Patch Approval"
                              : incStatus === "INVESTIGATION_FAILED"
                                ? "Re-investigate Issue"
                                : "Inspect AI Patch & Diff";
                      return (
                        <button
                          className="btn-primary"
                          style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "9px 16px" }}
                          onClick={() => onOpenIncident && onOpenIncident({ id: t.incidentId, title: t.title })}
                        >
                          {label} <ArrowRight size={14} />
                        </button>
                      );
                    })() : (
                      <button
                        className="btn-primary"
                        style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "9px 16px" }}
                        onClick={() => setConfiguringTicket(t)}
                      >
                        <PlayCircle size={15} />
                        Configure & Start AI Investigation
                      </button>
                    )}
                  </div>
                </div>

                {/* Full End-to-End Timeline on each Assigned Ticket! */}
                <div style={{
                  background: "var(--surface-3, #070b11)",
                  border: "1px solid var(--line, #1e2a3d)",
                  borderRadius: "10px",
                  padding: "12px 16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "10px",
                  fontSize: "11px"
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--text, #cbd5e1)" }}>
                    <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#10b981" }} />
                    <span>Reported: <strong>{t.createdAt ? new Date(t.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}</strong></span>
                  </div>

                  <span style={{ color: "#475569" }}>→</span>

                  <div style={{ display: "flex", alignItems: "center", gap: "6px", color: "var(--text, #cbd5e1)" }}>
                    <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#38bdf8" }} />
                    <span>Assigned: <strong>{t.assignedAt ? new Date(t.assignedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : (t.updatedAt ? new Date(t.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "Assigned")}</strong></span>
                  </div>

                  <span style={{ color: "#475569" }}>→</span>

                  <div style={{ display: "flex", alignItems: "center", gap: "6px", color: t.status === "RESOLVED" ? "#34d399" : "#c084fc" }}>
                    {t.status === "RESOLVED" ? (
                      <>
                        <CheckCircle2 size={12} />
                        <span>Completion Turnaround: <strong>{formatDurationFromMs(t.createdAt, t.resolvedAt)}</strong> (Resolved)</span>
                      </>
                    ) : (
                      <>
                        <Timer size={12} />
                        <span>Current Turnaround: <strong>{formatDurationFromMs(t.createdAt)}</strong> (In Progress)</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* RECENT INCIDENTS SECTION */}
      <div className="section-header">
        <div>
          <h2>Recent AI Incidents</h2>
          <p>Latest software engineering incidents diagnosed and patched by CodeGuard agents.</p>
        </div>
        <span className="incident-count">{incidents.length} incidents</span>
      </div>

      {loading ? (
        <div className="empty-state">Loading incidents...</div>
      ) : incidents.length === 0 ? (
        <div className="empty-state">
          <ShieldAlert size={32} />
          <h3>No incidents yet</h3>
          <p>
            Start an investigation on one of your assigned tickets above to generate automated AI resolutions.
          </p>
        </div>
      ) : (
        <>
          <div className="incident-list">
            {(showAllIncidents
              ? incidents.slice().reverse()
              : incidents.slice().reverse().slice(0, 5)
            ).map((incident) => (
              <IncidentCard
                key={incident.id}
                incident={incident}
                onOpen={onOpenIncident}
              />
            ))}
          </div>
          {incidents.length > 5 && (
            <div style={{ display: "flex", justifyContent: "center", gap: "10px", marginTop: "14px", flexWrap: "wrap" }}>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setShowAllIncidents((prev) => !prev)}
              >
                {showAllIncidents ? (
                  <>
                    <ChevronUp size={15} /> Show fewer
                  </>
                ) : (
                  <>
                    <ChevronDown size={15} /> See more ({incidents.length - 5} more)
                  </>
                )}
              </button>
              {onViewAllIncidents && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={onViewAllIncidents}
                >
                  Open AI Incidents <ArrowRight size={14} />
                </button>
              )}
            </div>
          )}
        </>
      )}

      {configuringTicket && (
        <LaunchInvestigationModal
          ticket={configuringTicket}
          onClose={() => setConfiguringTicket(null)}
          onLaunched={(info) => {
            loadData();
            if (onOpenIncident) onOpenIncident(info);
          }}
        />
      )}
    </div>
  );
}
