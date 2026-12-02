import React, { useState } from "react";
import { X, CheckCircle, FolderGit2 } from "lucide-react";
import { triageTicket, createProject } from "../api/hrApi";

export default function TriageModal({ ticket, projects, onClose, onTriaged }) {
  // Extract project name if specified in ticket title (e.g. "[Delivered Project: OrderOps]")
  const match = (ticket.title || "").match(/\[Delivered Project:\s*([^\]]+)\]/i);
  const extractedProjectName = match ? match[1].trim() : "";
  const existingMatchedProject = projects.find(
    (p) => extractedProjectName && p.name.toLowerCase() === extractedProjectName.toLowerCase()
  );

  const initialProjectId = existingMatchedProject
    ? String(existingMatchedProject.id)
    : extractedProjectName
      ? "AUTO_CREATE"
      : ticket.projectId
        ? String(ticket.projectId)
        : (projects[0]?.id ? String(projects[0].id) : "AUTO_CREATE");

  const [projectId, setProjectId] = useState(initialProjectId);
  const [priority, setPriority] = useState(ticket.priority || "HIGH");
  const [severity, setSeverity] = useState(ticket.severity || "HIGH");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);

    try {
      let finalProjectId = projectId;

      if (projectId === "AUTO_CREATE") {
        const projName = extractedProjectName || "Delivered Project";
        // Auto-provision project record behind the scenes without requiring HR to configure paths
        const createdProject = await createProject({
          name: projName,
          repositoryPath: `d:/AICodeGuard/test-repo`,
          gitRepositoryUrl: `file://d:/AICodeGuard/test-repo`,
          gitProvider: "LOCAL",
          gitBaseBranch: "main",
          technology: "Auto-Detected",
          teamId: 1,
        });

        finalProjectId = String(createdProject.id);
      }

      const res = await triageTicket(ticket.id, {
        projectId: Number(finalProjectId),
        priority,
        severity,
      });

      onTriaged(res);
      onClose();
    } catch (err) {
      setError(err.message || "Failed to save triage details.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "520px" }}>
        <div className="modal-header">
          <div>
            <span className="ticket-num-badge">{ticket.ticketNumber}</span>
            <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#fff", marginTop: "4px" }}>
              Triage Issue
            </h2>
          </div>
          <button className="modal-close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <p style={{ fontSize: "13px", color: "#94a3b8", marginBottom: "16px" }}>
          Classify technical severity and operational priority so this issue can be routed to the appropriate engineering team.
        </p>

        {error && <div className="alert-error" style={{ marginBottom: "16px", padding: "10px", borderRadius: "8px" }}>{error}</div>}

        <div style={{ background: "#0a0e1a", padding: "14px", borderRadius: "10px", marginBottom: "18px", border: "1px solid #1e293b" }}>
          <div style={{ fontSize: "11px", color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>Reporter's Summary</div>
          <div style={{ fontWeight: 600, color: "#fff", marginTop: "2px" }}>{ticket.title}</div>
          <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px" }}>
            Reported by: <strong>{ticket.reporterName || "Client"}</strong> ({ticket.reporterEmail})
          </div>
        </div>

        <form onSubmit={handleSave}>
          <div className="form-row">
            <label>Project / Delivered Software</label>
            <select
              required
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              {extractedProjectName && !existingMatchedProject && (
                <option value="AUTO_CREATE">
                  {extractedProjectName} (Reported Delivered Project)
                </option>
              )}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <span style={{ fontSize: "11px", color: "#64748b", marginTop: "4px", display: "block" }}>
              The software delivered by CodeGuard where the issue occurred.
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginTop: "16px" }}>
            <div className="form-row">
              <label>Operational Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option value="CRITICAL">CRITICAL (Immediate P0)</option>
                <option value="HIGH">HIGH (Urgent P1)</option>
                <option value="MEDIUM">MEDIUM (Standard P2)</option>
                <option value="LOW">LOW (Backlog P3)</option>
              </select>
            </div>

            <div className="form-row">
              <label>Technical Severity</label>
              <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
                <option value="CRITICAL">CRITICAL (Outage/Crash)</option>
                <option value="HIGH">HIGH (Feature Blocked)</option>
                <option value="MEDIUM">MEDIUM (Degraded/Error)</option>
                <option value="LOW">LOW (Minor/Cosmetic)</option>
              </select>
            </div>
          </div>

          <div className="modal-footer" style={{ marginTop: "24px" }}>
            <button className="btn-secondary" type="button" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button className="btn-purple" type="submit" disabled={busy}>
              {busy ? "Saving Triage…" : "Confirm Triage"}
              <CheckCircle size={15} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
