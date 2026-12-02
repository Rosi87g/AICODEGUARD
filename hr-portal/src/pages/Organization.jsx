import React, { useMemo, useState } from "react";
import { UserPlus, RefreshCw, CheckCircle2, Clock, ChevronDown, ChevronRight, Award } from "lucide-react";
import { createEmployee, assignEmployeeTeam } from "../api/hrApi";

function formatDuration(ms) {
  if (ms == null || Number.isNaN(ms) || ms < 0) return "—";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

function getResolutionMs(ticket) {
  const startRaw = ticket.assignedAt || ticket.createdAt;
  const endRaw = ticket.resolvedAt || ticket.updatedAt;
  if (!startRaw || !endRaw) return null;
  const start = new Date(startRaw).getTime();
  const end = new Date(endRaw).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.max(0, end - start);
}

export default function Organization({ teams, employees, tickets = [], onRefresh }) {
  const [showAddEmpModal, setShowAddEmpModal] = useState(false);
  const [empName, setEmpName] = useState("");
  const [empEmail, setEmpEmail] = useState("");
  const [empCode, setEmpCode] = useState("");
  const [empRole, setEmpRole] = useState("DEVELOPER");
  const [empTeamId, setEmpTeamId] = useState(teams[0]?.id ? String(teams[0].id) : "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [filterResolversOnly, setFilterResolversOnly] = useState(false);
  const [expandedEmpId, setExpandedEmpId] = useState(null);

  // Only technical and engineering resolvers belong to engineering teams (exclude HR & customer accounts)
  const isEngineeringStaff = (emp) => {
    const role = (emp.role || "").toUpperCase();
    const code = (emp.employeeCode || "").toUpperCase();
    return role !== "HR" && role !== "CUSTOMER" && !code.startsWith("HR-");
  };

  const engineeringStaff = useMemo(() => employees.filter(isEngineeringStaff), [employees]);

  const { employeeStats, teamStats, overallStats } = useMemo(() => {
    const empMap = new Map();
    const tmMap = new Map();

    const ensureEmp = (id) => {
      if (!empMap.has(id)) {
        empMap.set(id, {
          resolvedTickets: [],
          activeCount: 0,
          totalTimeMs: 0,
          timedCount: 0,
        });
      }
      return empMap.get(id);
    };

    const ensureTeam = (id) => {
      if (!tmMap.has(id)) {
        tmMap.set(id, {
          resolvedCount: 0,
          totalTimeMs: 0,
          timedCount: 0,
        });
      }
      return tmMap.get(id);
    };

    let totalResolved = 0;
    let totalTimeMs = 0;
    let totalTimedCount = 0;

    for (const t of tickets) {
      const status = (t.status || "").toUpperCase();
      const isResolved = status === "RESOLVED" || status === "CLOSED";
      const assigneeId = t.assigneeId;

      if (assigneeId != null) {
        const empEntry = ensureEmp(assigneeId);
        if (isResolved) {
          const durationMs = getResolutionMs(t);
          empEntry.resolvedTickets.push({ ...t, durationMs });
          if (durationMs != null) {
            empEntry.totalTimeMs += durationMs;
            empEntry.timedCount += 1;
          }
        } else {
          empEntry.activeCount += 1;
        }
      }

      if (isResolved) {
        const durationMs = getResolutionMs(t);
        totalResolved += 1;
        if (durationMs != null) {
          totalTimeMs += durationMs;
          totalTimedCount += 1;
        }

        // Attribute resolved bug to ticket's teamId or assignee's current team
        const assigneeEmp = engineeringStaff.find((e) => e.id === assigneeId);
        const resolvedTeamId = t.teamId ?? assigneeEmp?.team?.id ?? assigneeEmp?.teamId ?? null;
        if (resolvedTeamId != null) {
          const teamEntry = ensureTeam(resolvedTeamId);
          teamEntry.resolvedCount += 1;
          if (durationMs != null) {
            teamEntry.totalTimeMs += durationMs;
            teamEntry.timedCount += 1;
          }
        }
      }
    }

    const sortedResolvers = engineeringStaff
      .map((emp) => {
        const st = empMap.get(emp.id);
        return { emp, count: st?.resolvedTickets.length || 0 };
      })
      .sort((a, b) => b.count - a.count);

    const topResolver = sortedResolvers[0]?.count > 0 ? sortedResolvers[0] : null;

    return {
      employeeStats: empMap,
      teamStats: tmMap,
      overallStats: {
        totalResolved,
        totalTimeMs,
        avgTimeMs: totalTimedCount > 0 ? totalTimeMs / totalTimedCount : null,
        topResolver,
      },
    };
  }, [tickets, engineeringStaff]);

  const displayedStaff = useMemo(() => {
    const list = filterResolversOnly
      ? engineeringStaff.filter((e) => (employeeStats.get(e.id)?.resolvedTickets.length || 0) > 0)
      : engineeringStaff;
    return [...list].sort((a, b) => {
      const aCount = employeeStats.get(a.id)?.resolvedTickets.length || 0;
      const bCount = employeeStats.get(b.id)?.resolvedTickets.length || 0;
      return bCount - aCount || (a.name || "").localeCompare(b.name || "");
    });
  }, [engineeringStaff, employeeStats, filterResolversOnly]);

  const handleAddEmployee = async (e) => {
    e.preventDefault();
    if (!empTeamId) {
      setErr("Please select a team.");
      return;
    }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await createEmployee({
        name: empName,
        email: empEmail,
        employeeCode: empCode.trim() || undefined,
        role: empRole,
        teamId: Number(empTeamId),
      });
      setMsg(`Employee ${empName} added successfully!`);
      setEmpName("");
      setEmpEmail("");
      setEmpCode("");
      setShowAddEmpModal(false);
      onRefresh();
    } catch (error) {
      setErr(error.message || "Failed to create employee.");
    } finally {
      setBusy(false);
    }
  };

  const handleReassignTeam = async (employeeId, newTeamId) => {
    if (!newTeamId) return;
    try {
      await assignEmployeeTeam(employeeId, Number(newTeamId));
      onRefresh();
    } catch (error) {
      alert("Failed to reassign team: " + error.message);
    }
  };

  return (
    <div>
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "16px" }}>
        <div>
          <div className="page-tag">WORKFORCE STRUCTURE</div>
          <h1 className="page-title">Organization & Staff Directory</h1>
          <p className="page-desc">
            Manage company engineering teams and employee allocations for ticket routing.
          </p>
        </div>

        <div style={{ display: "flex", gap: "10px" }}>
          <button className="btn-secondary" onClick={onRefresh} style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button className="btn-purple" onClick={() => setShowAddEmpModal(true)}>
            <UserPlus size={15} /> Add Employee
          </button>
        </div>
      </div>

      {msg && <div className="alert-success" style={{ marginBottom: "16px", padding: "12px", borderRadius: "10px" }}>{msg}</div>}
      {err && <div className="alert-error" style={{ marginBottom: "16px", padding: "12px", borderRadius: "10px" }}>{err}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: "10px", marginBottom: "20px" }}>
        <div className="team-card" style={{ padding: "11px 14px" }}>
          <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>Total Resolved Bugs</div>
          <div style={{ fontSize: "20px", fontWeight: 800, color: "#34d399", marginTop: "3px" }}>{overallStats.totalResolved}</div>
          <div style={{ fontSize: "11px", color: "#64748b", marginTop: "1px" }}>All engineering teams</div>
        </div>
        <div className="team-card" style={{ padding: "11px 14px" }}>
          <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>Total Resolution Time</div>
          <div style={{ fontSize: "20px", fontWeight: 800, color: "#38bdf8", marginTop: "3px" }}>{formatDuration(overallStats.totalTimeMs)}</div>
          <div style={{ fontSize: "11px", color: "#64748b", marginTop: "1px" }}>Cumulative fix time</div>
        </div>
        <div className="team-card" style={{ padding: "11px 14px" }}>
          <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>Average Resolution Time</div>
          <div style={{ fontSize: "20px", fontWeight: 800, color: "#a78bfa", marginTop: "3px" }}>{formatDuration(overallStats.avgTimeMs)}</div>
          <div style={{ fontSize: "11px", color: "#64748b", marginTop: "1px" }}>Mean time per bug</div>
        </div>
        <div className="team-card" style={{ padding: "11px 14px" }}>
          <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>Top Bug Resolver</div>
          <div style={{ fontSize: "15px", fontWeight: 700, color: "#fff", marginTop: "5px", display: "flex", alignItems: "center", gap: "5px" }}>
            <Award size={15} color="#fbbf24" />
            {overallStats.topResolver ? overallStats.topResolver.emp.name : "—"}
          </div>
          <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
            {overallStats.topResolver
              ? `${overallStats.topResolver.count} resolved (${overallStats.topResolver.emp.team?.name || overallStats.topResolver.emp.teamName || "Unassigned"})`
              : "No resolved bugs yet"}
          </div>
        </div>
      </div>

      <div style={{ marginBottom: "24px" }}>
        <h2 style={{ fontSize: "16px", fontWeight: 700, color: "#fff", marginBottom: "12px" }}>
          Company Teams ({teams.length})
        </h2>
        <div className="org-grid">
          {teams.map((t) => {
            const memberCount = engineeringStaff.filter((e) => e.team?.id === t.id || e.teamId === t.id).length;
            const tStat = teamStats.get(t.id) || { resolvedCount: 0, totalTimeMs: 0, timedCount: 0 };
            const tAvgMs = tStat.timedCount > 0 ? tStat.totalTimeMs / tStat.timedCount : null;
            return (
              <div key={t.id} className="team-card">
                <div className="team-card-header">
                  <div className="team-title" title={t.name}>{t.name}</div>
                  <span className="badge badge-ASSIGNED" style={{ fontSize: "9.5px", padding: "2px 6px", flexShrink: 0 }}>
                    {t.department || "Engineering"}
                  </span>
                </div>
                <p className="team-desc" title={t.description || "Core engineering and technical services."}>
                  {t.description || "Core engineering and technical services."}
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px", padding: "6px 8px", background: "rgba(13, 20, 36, 0.7)", borderRadius: "7px", marginBottom: "8px", fontSize: "10px" }}>
                  <div>
                    <div style={{ color: "#64748b" }}>Resolved</div>
                    <div style={{ color: "#34d399", fontWeight: 700, fontSize: "12.5px" }}>{tStat.resolvedCount}</div>
                  </div>
                  <div>
                    <div style={{ color: "#64748b" }}>Total</div>
                    <div style={{ color: "#38bdf8", fontWeight: 700, fontSize: "12.5px" }}>{tStat.resolvedCount ? formatDuration(tStat.totalTimeMs) : "—"}</div>
                  </div>
                  <div>
                    <div style={{ color: "#64748b" }}>Avg</div>
                    <div style={{ color: "#a78bfa", fontWeight: 700, fontSize: "12.5px" }}>{formatDuration(tAvgMs)}</div>
                  </div>
                </div>
                <div className="team-footer">
                  <span>{memberCount} member{memberCount === 1 ? "" : "s"}</span>
                  <span style={{ color: "#34d399", fontWeight: 600 }}>Active</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
          <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#fff", margin: 0 }}>
            Engineering Staff Directory &amp; Bug Resolution Metrics ({displayedStaff.length})
          </h2>
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              className={!filterResolversOnly ? "btn-purple" : "btn-secondary"}
              style={{ padding: "6px 12px", fontSize: "12px" }}
              onClick={() => setFilterResolversOnly(false)}
            >
              All Staff ({engineeringStaff.length})
            </button>
            <button
              className={filterResolversOnly ? "btn-purple" : "btn-secondary"}
              style={{ padding: "6px 12px", fontSize: "12px" }}
              onClick={() => setFilterResolversOnly(true)}
            >
              Resolved Bugs Only ({engineeringStaff.filter((e) => (employeeStats.get(e.id)?.resolvedTickets.length || 0) > 0).length})
            </button>
          </div>
        </div>
        <div className="queue-card">
          <table className="queue-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Employee Code</th>
                <th>Role</th>
                <th>Assigned Team</th>
                <th>Resolved Bugs</th>
                <th>Total Time</th>
                <th>Avg Time</th>
                <th>Reassign Team</th>
              </tr>
            </thead>
            <tbody>
              {displayedStaff.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: "center", padding: "24px", color: "#64748b" }}>
                    No engineering employees match this filter.
                  </td>
                </tr>
              ) : displayedStaff.map((emp) => {
                const st = employeeStats.get(emp.id) || { resolvedTickets: [], activeCount: 0, totalTimeMs: 0, timedCount: 0 };
                const resolvedCount = st.resolvedTickets.length;
                const avgMs = st.timedCount > 0 ? st.totalTimeMs / st.timedCount : null;
                const isExpanded = expandedEmpId === emp.id;

                return (
                  <React.Fragment key={emp.id}>
                    <tr>
                      <td>
                        <div style={{ fontWeight: 600, color: "#fff" }}>{emp.name}</div>
                        <div style={{ fontSize: "11px", color: "#64748b" }}>{emp.email}</div>
                      </td>
                      <td>
                        <span className="ticket-num-badge">{emp.employeeCode || `EMP-${emp.id}`}</span>
                      </td>
                      <td>
                        <span className="user-role-chip">{emp.role || "DEVELOPER"}</span>
                      </td>
                      <td>
                        <span style={{ color: "#38bdf8", fontWeight: 500 }}>
                          {emp.team?.name || emp.teamName || "Unassigned"}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span
                            className={`badge ${resolvedCount > 0 ? "badge-RESOLVED" : ""}`}
                            style={{
                              fontSize: "12px",
                              fontWeight: 700,
                              ...(resolvedCount === 0 ? { background: "rgba(100,116,139,0.15)", color: "#94a3b8" } : {}),
                            }}
                          >
                            <CheckCircle2 size={12} style={{ marginRight: "4px", verticalAlign: "-1px" }} />
                            {resolvedCount}
                          </span>
                          {st.activeCount > 0 && (
                            <span style={{ fontSize: "11px", color: "#fbbf24" }}>+{st.activeCount} active</span>
                          )}
                          {resolvedCount > 0 && (
                            <button
                              type="button"
                              onClick={() => setExpandedEmpId(isExpanded ? null : emp.id)}
                              style={{
                                background: "transparent",
                                border: "1px solid #262e4a",
                                borderRadius: "6px",
                                color: "#94a3b8",
                                padding: "2px 6px",
                                fontSize: "11px",
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "3px",
                              }}
                            >
                              {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                              {isExpanded ? "Hide" : "Bugs"}
                            </button>
                          )}
                        </div>
                      </td>
                      <td>
                        <span style={{ color: resolvedCount > 0 ? "#38bdf8" : "#64748b", fontWeight: 600 }}>
                          {resolvedCount > 0 ? formatDuration(st.totalTimeMs) : "—"}
                        </span>
                      </td>
                      <td>
                        <span style={{ color: avgMs != null ? "#a78bfa" : "#64748b", fontWeight: 600 }}>
                          {formatDuration(avgMs)}
                        </span>
                      </td>
                      <td>
                        <select
                          style={{
                            background: "#0d1424",
                            border: "1px solid #262e4a",
                            borderRadius: "6px",
                            color: "#cbd5e1",
                            padding: "6px 10px",
                            fontSize: "12px",
                          }}
                          value={emp.team?.id || emp.teamId || ""}
                          onChange={(e) => handleReassignTeam(emp.id, e.target.value)}
                        >
                          <option value="">-- No Team --</option>
                          {teams.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                    {isExpanded && resolvedCount > 0 && (
                      <tr>
                        <td colSpan={8} style={{ background: "rgba(9, 14, 28, 0.85)", padding: "12px 18px" }}>
                          <div style={{ fontSize: "12px", fontWeight: 700, color: "#cbd5e1", marginBottom: "8px", display: "flex", alignItems: "center", gap: "6px" }}>
                            <Clock size={13} color="#34d399" />
                            Resolved Bugs by {emp.name} ({emp.team?.name || emp.teamName || "Unassigned"})
                          </div>
                          <div style={{ display: "grid", gap: "6px" }}>
                            {st.resolvedTickets.map((rt) => (
                              <div
                                key={rt.id}
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  flexWrap: "wrap",
                                  gap: "10px",
                                  padding: "8px 12px",
                                  borderRadius: "8px",
                                  background: "#0d1424",
                                  border: "1px solid #1e293b",
                                  fontSize: "12px",
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                  <span className="ticket-num-badge">{rt.ticketNumber}</span>
                                  <span style={{ color: "#fff", fontWeight: 600 }}>{rt.title}</span>
                                  {rt.projectName && (
                                    <span style={{ color: "#38bdf8", fontSize: "11px" }}>• {rt.projectName}</span>
                                  )}
                                  {rt.teamName && (
                                    <span style={{ color: "#94a3b8", fontSize: "11px" }}>({rt.teamName})</span>
                                  )}
                                </div>
                                <div style={{ display: "flex", alignItems: "center", gap: "12px", fontSize: "11px", color: "#94a3b8" }}>
                                  <span>
                                    Duration: <strong style={{ color: "#34d399" }}>{formatDuration(rt.durationMs)}</strong>
                                  </span>
                                  {rt.resolvedAt && (
                                    <span>Resolved {new Date(rt.resolvedAt).toLocaleString()}</span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {showAddEmpModal && (
        <div className="modal-overlay" onClick={() => setShowAddEmpModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#fff" }}>Add New Employee</h2>
              <button className="modal-close" onClick={() => setShowAddEmpModal(false)}>✕</button>
            </div>
            <form onSubmit={handleAddEmployee}>
              <div className="form-row">
                <label>Full Name</label>
                <input required placeholder="Jane Doe" value={empName} onChange={(e) => setEmpName(e.target.value)} />
              </div>
              <div className="form-row">
                <label>Work Email</label>
                <input required type="email" placeholder="jane.doe@company.com" value={empEmail} onChange={(e) => setEmpEmail(e.target.value)} />
              </div>
              <div className="form-row">
                <label>Employee Code (e.g. EMP-1002, DEV-101)</label>
                <input placeholder="Leave blank to auto-generate" value={empCode} onChange={(e) => setEmpCode(e.target.value)} />
              </div>
              <div className="form-row">
                <label>Role</label>
                <select value={empRole} onChange={(e) => setEmpRole(e.target.value)}>
                  <option value="DEVELOPER">DEVELOPER (Software Engineer)</option>
                  <option value="HR">HR (Operations & Triage)</option>
                  <option value="REPORTER">REPORTER (Employee / Staff)</option>
                </select>
              </div>
              <div className="form-row">
                <label>Assigned Team</label>
                <select required value={empTeamId} onChange={(e) => setEmpTeamId(e.target.value)}>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div className="modal-footer">
                <button className="btn-secondary" type="button" onClick={() => setShowAddEmpModal(false)}>Cancel</button>
                <button className="btn-purple" type="submit" disabled={busy}>
                  {busy ? "Saving…" : "Save Employee"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
