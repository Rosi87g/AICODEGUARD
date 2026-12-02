import React, { useState } from "react";
import { RefreshCw, Search, Filter, Bot, UserCheck, CheckCircle2, ChevronRight, Eye, Timer, Clock3 } from "lucide-react";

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

export default function TicketQueue({
  tickets,
  loading,
  onRefresh,
  onOpenTriage,
  onOpenAssign,
  onSelectTicket,
}) {
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [searchTerm, setSearchTerm] = useState("");

  const filteredTickets = tickets.filter((t) => {
    if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
    if (priorityFilter !== "ALL" && t.priority !== priorityFilter) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const matchNum = t.ticketNumber?.toLowerCase().includes(q);
      const matchTitle = t.title?.toLowerCase().includes(q);
      const matchReporter = t.reporterName?.toLowerCase().includes(q);
      const matchProject = t.projectName?.toLowerCase().includes(q);
      if (!matchNum && !matchTitle && !matchReporter && !matchProject) return false;
    }
    return true;
  });

  return (
    <div>
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "16px" }}>
        <div>
          <div className="page-tag">INCIDENT TRIAGE & ROUTING</div>
          <h1 className="page-title">Company Ticket Desk</h1>
          <p className="page-desc">
            Review incoming bug reports, set technical severity, and route issues to engineering teams and developers.
          </p>
        </div>

        <button className="btn-purple" onClick={onRefresh} disabled={loading} style={{ padding: "8px 16px", fontSize: "13px" }}>
          <RefreshCw size={14} className={loading ? "spin" : ""} /> Refresh Tickets
        </button>
      </div>

      <div style={{ display: "flex", gap: "12px", alignItems: "center", marginBottom: "20px", flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1, minWidth: "240px" }}>
          <Search size={15} style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
          <input
            style={{
              width: "100%",
              padding: "9px 12px 9px 36px",
              background: "#151a2d",
              border: "1px solid #262e4a",
              borderRadius: "8px",
              color: "#fff",
              fontSize: "13px",
              outline: "none",
            }}
            placeholder="Search by ticket #, title, reporter, or project…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div style={{ display: "flex", gap: "8px" }}>
          <select
            style={{
              background: "#151a2d",
              border: "1px solid #262e4a",
              borderRadius: "8px",
              color: "#cbd5e1",
              padding: "8px 12px",
              fontSize: "12px",
              fontWeight: 600,
              outline: "none",
            }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All Statuses ({tickets.length})</option>
            <option value="NEW">NEW (Needs Triage)</option>
            <option value="TRIAGED">TRIAGED (Ready to Assign)</option>
            <option value="ASSIGNED">ASSIGNED (In Work Queue)</option>
            <option value="IN_PROGRESS">IN_PROGRESS (Investigating)</option>
            <option value="RESOLVED">RESOLVED</option>
          </select>

          <select
            style={{
              background: "#151a2d",
              border: "1px solid #262e4a",
              borderRadius: "8px",
              color: "#cbd5e1",
              padding: "8px 12px",
              fontSize: "12px",
              fontWeight: 600,
              outline: "none",
            }}
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="ALL">All Priorities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>
      </div>

      <div className="queue-card">
        {filteredTickets.length === 0 ? (
          <div style={{ padding: "48px 20px", textAlign: "center", color: "#64748b" }}>
            No tickets match the selected filters.
          </div>
        ) : (
          <table className="queue-table">
            <thead>
              <tr>
                <th>Ticket</th>
                <th>Title / Summary</th>
                <th>Project</th>
                <th>Reporter</th>
                <th>Assigned To</th>
                <th>Timeline & Turnaround</th>
                <th>Status</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredTickets.map((t) => (
                <tr key={t.id}>
                  <td>
                    <span className="ticket-num-badge">{t.ticketNumber}</span>
                    {t.priority && (
                      <div className={`priority-${t.priority}`} style={{ fontSize: "10px", marginTop: "4px" }}>
                        {t.priority}
                      </div>
                    )}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, color: "#fff", maxWidth: "260px" }}>{t.title}</div>
                    <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                      {t.category?.replace("_", " ") || "Bug"}
                    </div>
                  </td>
                  <td>
                    <span style={{ color: "#38bdf8", fontWeight: 500 }}>{t.projectName || "Unassigned"}</span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 500 }}>{t.reporterName || "Employee"}</div>
                    <div style={{ fontSize: "11px", color: "#64748b" }}>{t.reporterEmail}</div>
                  </td>
                  <td>
                    {t.assigneeName ? (
                      <div>
                        <div style={{ fontWeight: 600, color: "#a78bfa" }}>{t.assigneeName}</div>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>{t.teamName || "Engineering"}</div>
                      </div>
                    ) : (
                      <span style={{ color: "#f59e0b", fontSize: "12px", fontStyle: "italic" }}>
                        Unassigned
                      </span>
                    )}
                  </td>
                  <td>
                    <div style={{ fontSize: "11px", display: "flex", flexDirection: "column", gap: "2px" }}>
                      <span style={{ color: "#94a3b8" }}>
                        Reported: <strong style={{ color: "#cbd5e1" }}>{t.createdAt ? new Date(t.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "—"}</strong>
                      </span>
                      {t.assignedAt && (
                        <span style={{ color: "#94a3b8" }}>
                          Assigned: <strong style={{ color: "#a78bfa" }}>{new Date(t.assignedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</strong>
                        </span>
                      )}
                      <div style={{ marginTop: "3px" }}>
                        {t.status === "RESOLVED" ? (
                          <span style={{ fontSize: "10px", fontWeight: 700, padding: "2px 6px", borderRadius: "4px", background: "rgba(16, 185, 129, 0.15)", color: "#34d399", border: "1px solid rgba(16, 185, 129, 0.3)" }}>
                            Completed in {formatDurationFromMs(t.createdAt, t.resolvedAt)}
                          </span>
                        ) : (
                          <span style={{ fontSize: "10px", fontWeight: 600, color: "#c084fc", display: "inline-flex", alignItems: "center", gap: "3px" }}>
                            <Timer size={10} /> Elapsed: {formatDurationFromMs(t.createdAt)}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className={`badge badge-${t.status}`}>{t.status}</span>
                    {t.incidentId && (
                      <div style={{ marginTop: "4px", fontSize: "10px", color: "#c084fc", display: "flex", alignItems: "center", gap: "3px" }}>
                        <Bot size={11} /> AI Incident #{t.incidentId}
                      </div>
                    )}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <div style={{ display: "inline-flex", gap: "6px" }}>
                      {t.status === "NEW" && (
                        <button className="btn-action btn-triage" onClick={() => onOpenTriage(t)}>
                          Triage
                        </button>
                      )}

                      {(t.status === "NEW" || t.status === "TRIAGED" || t.status === "ASSIGNED") && (
                        <button className="btn-action btn-assign" onClick={() => onOpenAssign(t)}>
                          {t.assigneeName ? "Reassign" : "Assign"}
                        </button>
                      )}

                      <button
                        className="btn-action"
                        style={{ background: "#262e4a", color: "#cbd5e1" }}
                        onClick={() => onSelectTicket(t)}
                        title="View Full Details"
                      >
                        <Eye size={13} /> Details
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
