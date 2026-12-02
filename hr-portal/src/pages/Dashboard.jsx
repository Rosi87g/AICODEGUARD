import React from "react";
import { Inbox, AlertTriangle, UserCheck, CheckCircle2, Clock, ArrowRight, RefreshCw } from "lucide-react";

export default function Dashboard({ tickets, loading, onRefresh, onNavigateQueue, onOpenTriage, onOpenAssign }) {
  const total = tickets.length;
  const newTickets = tickets.filter((t) => t.status === "NEW").length;
  const triaged = tickets.filter((t) => t.status === "TRIAGED").length;
  const inProgress = tickets.filter((t) => t.status === "ASSIGNED" || t.status === "IN_PROGRESS").length;
  const resolved = tickets.filter((t) => t.status === "RESOLVED").length;

  const urgentTickets = tickets.filter((t) => (t.priority === "CRITICAL" || t.priority === "HIGH") && t.status !== "RESOLVED");
  const unassigned = tickets.filter((t) => t.status === "NEW" || t.status === "TRIAGED");

  return (
    <div>
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "16px" }}>
        <div>
          <div className="page-tag">OPERATIONAL INTELLIGENCE</div>
          <h1 className="page-title">HR &amp; Triage Dashboard</h1>
          <p className="page-desc">
            High-level overview of employee reported software issues, triage throughput, and engineering team workload.
          </p>
        </div>
        {onRefresh && (
          <button
            className="btn-secondary"
            onClick={onRefresh}
            disabled={loading}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <RefreshCw size={14} className={loading ? "spin" : ""} />
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        )}
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Total Reported</div>
            <div className="kpi-val">{total}</div>
          </div>
          <div className="kpi-icon" style={{ background: "rgba(139, 92, 246, 0.15)", color: "#a78bfa" }}>
            <Inbox size={22} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Needs Triage</div>
            <div className="kpi-val" style={{ color: "#fbbf24" }}>{newTickets}</div>
          </div>
          <div className="kpi-icon" style={{ background: "rgba(245, 158, 11, 0.15)", color: "#fbbf24" }}>
            <AlertTriangle size={22} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Ready To Assign</div>
            <div className="kpi-val" style={{ color: "#60a5fa" }}>{triaged}</div>
          </div>
          <div className="kpi-icon" style={{ background: "rgba(59, 130, 246, 0.15)", color: "#60a5fa" }}>
            <UserCheck size={22} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">In Engineering / AI</div>
            <div className="kpi-val" style={{ color: "#c084fc" }}>{inProgress}</div>
          </div>
          <div className="kpi-icon" style={{ background: "rgba(168, 85, 247, 0.15)", color: "#c084fc" }}>
            <Clock size={22} />
          </div>
        </div>

        <div className="kpi-card">
          <div>
            <div className="kpi-label">Resolved Issues</div>
            <div className="kpi-val" style={{ color: "#34d399" }}>{resolved}</div>
          </div>
          <div className="kpi-icon" style={{ background: "rgba(16, 185, 129, 0.15)", color: "#34d399" }}>
            <CheckCircle2 size={22} />
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: "24px", marginBottom: "32px" }}>
        <div className="queue-card" style={{ padding: "24px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
            <h3 style={{ fontSize: "16px", fontWeight: 700, color: "#fff" }}>
              Action Required: Pending Triage & Assignment ({unassigned.length})
            </h3>
            <button
              className="btn-action btn-triage"
              onClick={onNavigateQueue}
              style={{ padding: "4px 10px", fontSize: "11px" }}
            >
              View Full Desk <ArrowRight size={12} />
            </button>
          </div>

          {unassigned.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 16px", color: "#64748b" }}>
              <CheckCircle2 size={32} color="#10b981" style={{ marginBottom: "8px" }} />
              <div>All reported tickets are triaged and assigned! Great job.</div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {unassigned.slice(0, 4).map((t) => (
                <div
                  key={t.id}
                  style={{
                    background: "#090d19",
                    border: "1px solid #1e263d",
                    borderRadius: "10px",
                    padding: "14px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "12px",
                  }}
                >
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
                      <span className="ticket-num-badge">{t.ticketNumber}</span>
                      <span className={`badge badge-${t.status}`}>{t.status}</span>
                      <span style={{ fontSize: "11px", color: "#94a3b8" }}>{t.projectName || "General"}</span>
                    </div>
                    <div style={{ fontSize: "14px", fontWeight: 600, color: "#fff" }}>{t.title}</div>
                    <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                      Reporter: {t.reporterName} ({t.reporterEmail})
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "8px" }}>
                    {t.status === "NEW" ? (
                      <button className="btn-action btn-triage" onClick={() => onOpenTriage(t)}>
                        Triage
                      </button>
                    ) : (
                      <button className="btn-action btn-assign" onClick={() => onOpenAssign(t)}>
                        Assign
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="queue-card" style={{ padding: "24px" }}>
          <h3 style={{ fontSize: "16px", fontWeight: 700, color: "#fff", marginBottom: "16px" }}>
            Urgent / High Priority Issues ({urgentTickets.length})
          </h3>

          {urgentTickets.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 16px", color: "#64748b" }}>
              <div>No critical or high-priority tickets active.</div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {urgentTickets.slice(0, 4).map((t) => (
                <div
                  key={t.id}
                  style={{
                    background: "#090d19",
                    border: "1px solid #2d1f3b",
                    borderRadius: "10px",
                    padding: "12px 14px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                    <span className="ticket-num-badge">{t.ticketNumber}</span>
                    <span className={`priority-${t.priority}`} style={{ fontSize: "11px", fontWeight: 700 }}>
                      {t.priority} / {t.severity || "P1"}
                    </span>
                  </div>
                  <div style={{ fontSize: "13px", fontWeight: 600, color: "#fff" }}>{t.title}</div>
                  <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "4px" }}>
                    Assigned: {t.assigneeName ? `${t.assigneeName} (${t.teamName})` : "Unassigned"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
