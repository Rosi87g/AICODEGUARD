import React, { useState } from "react";
import { X, UserCheck } from "lucide-react";
import { assignTicket } from "../api/hrApi";

export default function AssignModal({ ticket, teams, employees, onClose, onAssigned }) {
  // Only developers and engineers can be assigned to solve tickets (exclude HR and Customers)
  const isDeveloper = (emp) => {
    const role = (emp.role || "").toUpperCase();
    const code = (emp.employeeCode || "").toUpperCase();
    return role !== "HR" && role !== "CUSTOMER" && !code.startsWith("HR-");
  };

  const allDevelopers = employees.filter(isDeveloper);

  // Auto-detect initial developer and their team
  const initialDev = allDevelopers.find(e => String(e.id) === String(ticket.assigneeId)) || allDevelopers[0];
  const initialTeamId = initialDev ? String(initialDev.teamId || initialDev.team?.id || teams[0]?.id || "") : (teams[0]?.id ? String(teams[0].id) : "");

  const [selectedTeamId, setSelectedTeamId] = useState(ticket.teamId ? String(ticket.teamId) : initialTeamId);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(initialDev ? String(initialDev.id) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleTeamChange = (e) => {
    const tid = e.target.value;
    setSelectedTeamId(tid);
    const emps = allDevelopers.filter((emp) => String(emp.teamId || emp.team?.id) === String(tid));
    if (emps.length > 0) {
      setSelectedEmployeeId(String(emps[0].id));
    } else {
      setSelectedEmployeeId("");
    }
  };

  const handleEmployeeChange = (e) => {
    const eid = e.target.value;
    setSelectedEmployeeId(eid);
    const emp = allDevelopers.find(e => String(e.id) === String(eid));
    if (emp && (emp.teamId || emp.team?.id)) {
      setSelectedTeamId(String(emp.teamId || emp.team?.id));
    }
  };

  const handleAssign = async (e) => {
    e.preventDefault();
    if (!selectedEmployeeId) {
      setError("Please select an assigned developer.");
      return;
    }
    setError("");
    setBusy(true);

    try {
      const assignedEmp = allDevelopers.find(e => String(e.id) === String(selectedEmployeeId));
      const teamIdToSend = (assignedEmp && (assignedEmp.teamId || assignedEmp.team?.id))
        ? Number(assignedEmp.teamId || assignedEmp.team?.id)
        : Number(selectedTeamId);

      const res = await assignTicket(ticket.id, {
        teamId: teamIdToSend,
        employeeId: Number(selectedEmployeeId),
      });
      onAssigned(res);
      onClose();
    } catch (err) {
      setError(err.message || "Failed to assign ticket.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="ticket-num-badge">{ticket.ticketNumber}</span>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#fff", marginTop: "4px" }}>
              Assign Ticket to Engineering
            </h2>
          </div>
          <button className="modal-close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <p style={{ fontSize: "13px", color: "#94a3b8", marginBottom: "16px" }}>
          Route this issue to an engineering team and assign a primary developer who will solve the issue using AI CodeGuard.
        </p>

        {error && <div className="alert-error" style={{ marginBottom: "16px", padding: "10px", borderRadius: "8px" }}>{error}</div>}

        <div style={{ background: "#0a0e1a", padding: "14px", borderRadius: "10px", marginBottom: "18px" }}>
          <div style={{ fontSize: "11px", color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>Issue</div>
          <div style={{ fontWeight: 600, color: "#fff", marginTop: "2px" }}>{ticket.title}</div>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px" }}>
            Project: <strong style={{ color: "#38bdf8" }}>{ticket.projectName || "General"}</strong> · Priority:{" "}
            <strong style={{ color: "#fbbf24" }}>{ticket.priority || "Pending Triage"}</strong>
          </div>
        </div>

        <form onSubmit={handleAssign}>
          <div className="form-row">
            <label>Assigned Engineering Team</label>
            <select
              required
              value={selectedTeamId}
              onChange={handleTeamChange}
            >
              <option value="">-- Select Team --</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.department || "Engineering"})
                </option>
              ))}
            </select>
          </div>

          <div className="form-row">
            <label>Assigned Developer / Engineer</label>
            <select
              required
              value={selectedEmployeeId}
              onChange={handleEmployeeChange}
              disabled={allDevelopers.length === 0}
            >
              {allDevelopers.length === 0 ? (
                <option value="">No developers available</option>
              ) : (
                allDevelopers.map((emp) => {
                  const empTeamName = teams.find(t => String(t.id) === String(emp.teamId || emp.team?.id))?.name;
                  return (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.employeeCode || "Developer"}) · {emp.email} {empTeamName ? `[${empTeamName}]` : ""}
                    </option>
                  );
                })
              )}
            </select>
            <span style={{ fontSize: "11px", color: "#64748b" }}>
              Selecting an engineer automatically links their engineering team.
            </span>
          </div>

          <div className="modal-footer">
            <button className="btn-secondary" type="button" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button className="btn-purple" type="submit" disabled={busy || !selectedEmployeeId}>
              {busy ? "Assigning…" : "Confirm Assignment"}
              <UserCheck size={15} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
