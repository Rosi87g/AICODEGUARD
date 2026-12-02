import React, { useEffect, useState } from "react";
import { AlertCircle, Clock3, RefreshCw, Ticket, PlayCircle, Users, User, ArrowRight, Timer, CheckCircle2, FolderGit2, ChevronDown, ChevronRight } from "lucide-react";
import { createIncidentFromTicket, getMyTickets, getAllTickets, investigateIncident } from "../api/codeGuardApi";
import { getUser } from "../auth/auth";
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

const tone = (v) => (v === "HIGH" || v === "CRITICAL" ? "danger" : v === "LOW" ? "calm" : "warn");
const pill = (v, c = "neutral") => <span className={`my-ticket-pill ${c}`}>{String(v || "").replaceAll("_", " ")}</span>;

export default function MyTickets({ onOpenIncident }) {
  const [filter, setFilter] = useState("all"); // "my" or "all"
  const [myTicketsList, setMyTicketsList] = useState([]);
  const [allTicketsList, setAllTicketsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [action, setAction] = useState(null);
  const [configuringTicket, setConfiguringTicket] = useState(null);
  const [expandedIds, setExpandedIds] = useState({});
  const [initialLoaded, setInitialLoaded] = useState(false);

  const toggleExpanded = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const currentUser = getUser() || {};

  const load = async (silent = false) => {
    if (!silent && !initialLoaded) setLoading(true);
    setError("");
    try {
      const [myRes, allRes] = await Promise.allSettled([
        getMyTickets(),
        getAllTickets(),
      ]);

      const myData = myRes.status === "fulfilled" && Array.isArray(myRes.value) ? myRes.value : [];
      const allData = allRes.status === "fulfilled" && Array.isArray(allRes.value) ? allRes.value : [];

      setMyTicketsList(myData);
      setAllTicketsList(allData);

      // Only set initial default tab once on first load, never interrupt user's selected tab
      if (!initialLoaded) {
        if (myData.length > 0) {
          setFilter("my");
        } else {
          setFilter("all");
        }
        setInitialLoaded(true);
      }
    } catch (e) {
      if (!silent) setError(e.message || "Failed to load tickets.");
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    load(false);
    const timer = setInterval(() => load(true), 8000);
    return () => clearInterval(timer);
  }, [initialLoaded]);

  const displayedTickets = filter === "my" ? myTicketsList : allTicketsList;

  const start = async (id) => {
    setAction(id);
    setError("");
    try {
      const t = await createIncidentFromTicket(id);
      if (t.incidentId) {
        try {
          await investigateIncident(t.incidentId);
        } catch (e) {
          console.warn("Auto-investigation trigger error (can be triggered manually in Incident Details):", e);
        }
        if (onOpenIncident) {
          onOpenIncident({ id: t.incidentId, title: t.title });
        }
      }
      await load();
    } catch (e) {
      setError(e.message || "Failed to create AI incident.");
    } finally {
      setAction(null);
    }
  };

  return (
    <section className="my-tickets-page">
      <div className="my-tickets-header">
        <div>
          <div className="my-eyebrow">DEVELOPER WORK QUEUE</div>
          <h1>Assigned Tickets & Issues</h1>
          <p>
            Incoming software defects triaged by CodeGuard HR. Launch multi-agent autonomous investigation to diagnose the root cause and generate a patch.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          {/* Filter switcher */}
          <div style={{ display: "inline-flex", background: "var(--surface-2, #111925)", border: "1px solid var(--line, #28354b)", borderRadius: "8px", padding: "3px" }}>
            <button
              style={{
                background: filter === "my" ? "var(--primary, #2563eb)" : "transparent",
                color: filter === "my" ? "#fff" : "var(--muted, #94a3b8)",
                border: "none",
                borderRadius: "6px",
                padding: "6px 12px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
              onClick={() => setFilter("my")}
            >
              <User size={13} />
              Assigned to Me ({myTicketsList.length})
            </button>
            <button
              style={{
                background: filter === "all" ? "var(--primary, #2563eb)" : "transparent",
                color: filter === "all" ? "#fff" : "var(--muted, #94a3b8)",
                border: "none",
                borderRadius: "6px",
                padding: "6px 12px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
              onClick={() => setFilter("all")}
            >
              <Users size={13} />
              All Engineering Issues ({allTicketsList.length})
            </button>
          </div>

          <button className="my-refresh" onClick={() => load(false)}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="my-error">
          <AlertCircle size={16} />
          {error}
        </div>
      )}

      {loading ? (
        <div className="my-empty">Loading assigned software issues…</div>
      ) : !displayedTickets.length ? (
        <div className="my-empty">
          <Ticket size={28} />
          <strong>
            {filter === "my" ? "No tickets assigned directly to your current account" : "No tickets currently in the engineering queue"}
          </strong>
          <span>
            {filter === "my" && allTicketsList.length > 0 ? (
              <button
                style={{ background: "transparent", color: "var(--accent, #38bdf8)", border: "none", textDecoration: "underline", cursor: "pointer", marginTop: "6px", fontWeight: 600 }}
                onClick={() => setFilter("all")}
              >
                Click here to view All Engineering Issues ({allTicketsList.length} available)
              </button>
            ) : (
              "Incoming software issues assigned by CodeGuard HR will appear here."
            )}
          </span>
        </div>
      ) : (
        <div className="my-ticket-list">
          {displayedTickets.map((t) => {
            const isExpanded = Boolean(expandedIds[t.id]);
            return (
            <article className="my-ticket-card" key={t.id} style={{ padding: "16px 20px", gap: "10px" }}>
              <div className="my-ticket-top" style={{ alignItems: "flex-start" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "4px" }}>
                    <strong>{t.ticketNumber}</strong>
                    {pill(t.priority, tone(t.priority))}
                    {pill(t.status)}
                    <span style={{ fontSize: "12px", color: "#38bdf8", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                      <FolderGit2 size={12} /> {t.projectName || "Delivered Project"}
                    </span>
                    <span style={{ fontSize: "12px", color: "#94a3b8" }}>
                      Assignee: <strong>{t.assigneeName || t.assigneeEmail || "Pending"}</strong>
                    </span>
                    <span style={{ fontSize: "12px", color: t.status === "RESOLVED" ? "#34d399" : "#c084fc", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                      <Timer size={12} /> {t.status === "RESOLVED" ? `Done in ${formatDurationFromMs(t.createdAt, t.resolvedAt)}` : formatDurationFromMs(t.createdAt)}
                    </span>
                  </div>
                  <h3 style={{ margin: "2px 0 0" }}>{t.title}</h3>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={() => toggleExpanded(t.id)}
                    style={{
                      background: "rgba(148, 163, 184, 0.1)",
                      border: "1px solid rgba(148, 163, 184, 0.25)",
                      borderRadius: "8px",
                      padding: "7px 12px",
                      color: "#cbd5e1",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                    }}
                  >
                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    {isExpanded ? "Hide full details" : "Full details"}
                  </button>

                  {t.incidentId ? (
                    <button
                      className="my-start"
                      style={{ background: "linear-gradient(135deg, #7c3aed, #4f46e5)", padding: "8px 14px" }}
                      onClick={() => onOpenIncident && onOpenIncident({ id: t.incidentId, title: t.title })}
                    >
                      Inspect AI Fix & Diff <ArrowRight size={14} />
                    </button>
                  ) : (
                    <button
                      className="my-start"
                      style={{ padding: "8px 14px" }}
                      onClick={() => setConfiguringTicket(t)}
                    >
                      <PlayCircle size={15} />
                      Configure & Start AI Investigation
                    </button>
                  )}
                </div>
              </div>

              {isExpanded && (
                <div style={{ borderTop: "1px solid rgba(148, 163, 184, 0.14)", paddingTop: "12px", marginTop: "4px", display: "flex", flexDirection: "column", gap: "10px" }}>
                  <p style={{ margin: 0 }}>{t.description}</p>

                  <div className="my-ticket-meta">
                    <span>
                      <strong>Severity:</strong> {t.severity || "Standard"}
                    </span>
                    <span>
                      <Clock3 size={14} /> Reported {t.createdAt ? new Date(t.createdAt).toLocaleString() : ""}
                    </span>
                  </div>

                  {/* End-to-End Timeline & Completion Turnaround */}
                  <div
                    style={{
                      background: "rgba(15, 23, 42, 0.75)",
                      border: "1px solid rgba(56, 189, 248, 0.22)",
                      borderRadius: "10px",
                      padding: "10px 14px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "12px",
                      fontSize: "12px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#10b981", boxShadow: "0 0 6px #10b981" }} />
                      <div>
                        <span style={{ color: "var(--muted, #94a3b8)", fontSize: "11px", display: "block" }}>1. Reported</span>
                        <strong style={{ color: "#e2e8f0" }}>{t.createdAt ? new Date(t.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}</strong>
                      </div>
                    </div>

                    <span style={{ color: "#475569", fontWeight: 700 }}>→</span>

                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: t.assignedAt ? "#38bdf8" : "#64748b", boxShadow: t.assignedAt ? "0 0 6px #38bdf8" : "none" }} />
                      <div>
                        <span style={{ color: "var(--muted, #94a3b8)", fontSize: "11px", display: "block" }}>2. Assigned</span>
                        <strong style={{ color: t.assignedAt ? "#38bdf8" : "#94a3b8" }}>
                          {t.assignedAt ? new Date(t.assignedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : (t.assigneeName ? "Assigned" : "Pending HR Routing")}
                        </strong>
                      </div>
                    </div>

                    <span style={{ color: "#475569", fontWeight: 700 }}>→</span>

                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: t.status === "RESOLVED" ? "#10b981" : (t.incidentId ? "#c084fc" : "#64748b"), boxShadow: t.status === "RESOLVED" ? "0 0 6px #10b981" : "none" }} />
                      <div>
                        <span style={{ color: "var(--muted, #94a3b8)", fontSize: "11px", display: "block" }}>3. Resolution Pipeline</span>
                        <strong style={{ color: t.status === "RESOLVED" ? "#34d399" : (t.incidentId ? "#c084fc" : "#94a3b8") }}>
                          {t.status === "RESOLVED" ? "Resolved & Validated" : (t.incidentId ? `AI Incident #${t.incidentId} Active` : "Ready to Investigate")}
                        </strong>
                      </div>
                    </div>

                    <div style={{ marginLeft: "auto", borderLeft: "1px solid rgba(255, 255, 255, 0.1)", paddingLeft: "16px" }}>
                      <span style={{ color: "var(--muted, #94a3b8)", fontSize: "11px", display: "block" }}>
                        {t.status === "RESOLVED" ? "Total Turnaround Time" : "Active Turnaround"}
                      </span>
                      {t.status === "RESOLVED" ? (
                        <span style={{ color: "#34d399", fontWeight: 700, fontSize: "13px", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                          <CheckCircle2 size={13} /> Completed in {formatDurationFromMs(t.createdAt, t.resolvedAt)}
                        </span>
                      ) : (
                        <span style={{ color: "#c084fc", fontWeight: 700, fontSize: "13px", display: "inline-flex", alignItems: "center", gap: "4px" }}>
                          <Timer size={13} /> {formatDurationFromMs(t.createdAt)} (In Progress)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="my-ticket-detail-grid">
                    <div>
                      <b>Reporter</b>
                      <span>{t.reporterName || "Client"} · {t.reporterEmail || "—"}</span>
                    </div>
                    <div>
                      <b>Expected Behavior</b>
                      <span>{t.expectedBehavior || "Not supplied"}</span>
                    </div>
                    <div>
                      <b>Actual Behavior</b>
                      <span>{t.actualBehavior || "Not supplied"}</span>
                    </div>
                    <div>
                      <b>Steps to Reproduce</b>
                      <span>{t.stepsToReproduce || "Not supplied"}</span>
                    </div>
                    {t.environment && (
                      <div style={{ gridColumn: "span 2" }}>
                        <b>Environment / Setup</b>
                        <span>{t.environment}</span>
                      </div>
                    )}
                  </div>

                  {t.logs && <pre className="my-ticket-logs">{t.logs}</pre>}
                </div>
              )}
            </article>
            );
          })}
        </div>
      )}

      {configuringTicket && (
        <LaunchInvestigationModal
          ticket={configuringTicket}
          onClose={() => setConfiguringTicket(null)}
          onLaunched={(info) => {
            load();
            if (onOpenIncident) onOpenIncident(info);
          }}
        />
      )}
    </section>
  );
}
