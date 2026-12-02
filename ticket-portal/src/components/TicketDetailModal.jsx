import React from "react";
import { X, Clock, FolderGit2, Users, Bot, CheckCircle, ShieldAlert } from "lucide-react";

export default function TicketDetailModal({ ticket, onClose }) {
  if (!ticket) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <span className="ticket-num">{ticket.ticketNumber}</span>
            <h2 style={{ fontSize: "20px", fontWeight: 700, color: "#fff", marginTop: "4px" }}>
              {ticket.title}
            </h2>
          </div>
          <button className="modal-close-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
          <span className={`status-badge status-${ticket.status}`}>{ticket.status}</span>
          {ticket.category && (
            <span className="user-role-chip" style={{ color: "#a5b4fc", background: "rgba(99,102,241,0.15)" }}>
              {ticket.category}
            </span>
          )}
          {ticket.incidentId && (
            <span className="ai-linked-pill">
              <Bot size={13} /> AI Incident #{ticket.incidentId}
            </span>
          )}
        </div>

        <div className="detail-section">
          <div className="detail-section-title">Description</div>
          <div className="detail-box">{ticket.description}</div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", marginTop: "14px" }}>
          <div>
            <div className="detail-section-title">Expected Behavior</div>
            <div className="detail-box">{ticket.expectedBehavior || "Not specified"}</div>
          </div>
          <div>
            <div className="detail-section-title">Actual Behavior</div>
            <div className="detail-box">{ticket.actualBehavior || "Not specified"}</div>
          </div>
        </div>

        {ticket.stepsToReproduce && (
          <div className="detail-section">
            <div className="detail-section-title">Steps To Reproduce</div>
            <div className="detail-box">{ticket.stepsToReproduce}</div>
          </div>
        )}

        {ticket.environment && (
          <div className="detail-section">
            <div className="detail-section-title">Environment</div>
            <div className="detail-box">{ticket.environment}</div>
          </div>
        )}

        {ticket.logs && (
          <div className="detail-section">
            <div className="detail-section-title">Error Logs / Stack Trace</div>
            <div className="detail-box">
              <pre>{ticket.logs}</pre>
            </div>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px", marginTop: "16px" }}>
          <div className="detail-box" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <FolderGit2 size={18} color="#38bdf8" />
            <div>
              <div style={{ fontSize: "11px", color: "#64748b" }}>Project</div>
              <div style={{ fontWeight: 600, color: "#fff" }}>{ticket.projectName || "Pending Assignment"}</div>
            </div>
          </div>

          <div className="detail-box" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <Users size={18} color="#818cf8" />
            <div>
              <div style={{ fontSize: "11px", color: "#64748b" }}>Assigned Developer</div>
              <div style={{ fontWeight: 600, color: "#fff" }}>
                {ticket.assigneeName ? `${ticket.assigneeName} (${ticket.teamName || "Team"})` : "Triage in progress"}
              </div>
            </div>
          </div>
        </div>

        {ticket.status === "RESOLVED" && ticket.resolutionMessage && (
          <div className="detail-section">
            <div className="detail-section-title" style={{ color: "#34d399", display: "flex", alignItems: "center", gap: "6px" }}>
              <CheckCircle size={15} /> Resolution Summary
            </div>
            <div className="resolution-box">
              {ticket.resolutionMessage}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
