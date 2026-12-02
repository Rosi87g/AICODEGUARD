import React, { useState, useEffect } from "react";
import { Search, Bot, CheckCircle2, Clock, FolderGit2, User, AlertCircle, ArrowRight } from "lucide-react";
import { trackTicketByNumber, trackTicketsByEmail } from "../api/ticketApi";

const STAGES = [
  { key: "NEW", label: "1. Received", desc: "Reported by customer/QA" },
  { key: "TRIAGED", label: "2. Triaged", desc: "Reviewed by HR/Ops" },
  { key: "ASSIGNED", label: "3. Assigned", desc: "Assigned to engineer" },
  { key: "IN_PROGRESS", label: "4. AI Investigation", desc: "AI CodeGuard debugging" },
  { key: "RESOLVED", label: "5. Resolved", desc: "Fix validated & closed" },
];

function getStageIndex(status) {
  switch (status) {
    case "NEW": return 0;
    case "TRIAGED": return 1;
    case "ASSIGNED": return 2;
    case "IN_PROGRESS": return 3;
    case "RESOLVED": return 4;
    default: return 0;
  }
}

export default function TrackTicket({ initialTicketNumber }) {
  const [query, setQuery] = useState(initialTicketNumber || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ticket, setTicket] = useState(null);
  const [emailResults, setEmailResults] = useState([]);

  const handleSearch = async (targetQuery) => {
    const q = (targetQuery || query).trim();
    if (!q) {
      setError("Please enter a ticket number (e.g. BUG-00001) or your email address.");
      return;
    }
    setError("");
    setLoading(true);
    setTicket(null);
    setEmailResults([]);

    try {
      if (q.includes("@")) {
        // Search by email
        const res = await trackTicketsByEmail(q);
        if (!res || res.length === 0) {
          setError(`No reported tickets found for email: ${q}`);
        } else {
          setEmailResults(res);
          if (res.length === 1) {
            setTicket(res[0]);
          }
        }
      } else {
        // Search by ticket number
        const res = await trackTicketByNumber(q);
        setTicket(res);
      }
    } catch (err) {
      setError(err.message || "Could not find ticket. Check ticket number and retry.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialTicketNumber) {
      handleSearch(initialTicketNumber);
    }
  }, [initialTicketNumber]);

  const currentStage = ticket ? getStageIndex(ticket.status) : -1;

  return (
    <div>
      <div className="page-header">
        <div className="page-tag">REAL-TIME TICKET TRACKER</div>
        <h1 className="page-title">Track Issue Resolution Progress</h1>
        <p className="page-desc">
          Enter your Ticket ID (e.g. BUG-00001) or your email address to check the live triage, assignment, and AI CodeGuard resolution status.
        </p>
      </div>

      <div className="tracker-search-box">
        <div style={{ position: "relative", flex: 1 }}>
          <Search size={18} style={{ position: "absolute", left: "14px", top: "50%", transform: "translateY(-50%)", color: "#64748b" }} />
          <input
            style={{
              width: "100%",
              padding: "13px 14px 13px 44px",
              background: "#111827",
              border: "1px solid #233148",
              borderRadius: "10px",
              color: "#fff",
              fontSize: "14px",
              fontFamily: "inherit",
              outline: "none",
            }}
            placeholder="Enter Ticket Number (e.g. BUG-00001) or your work email…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          />
        </div>

        <button className="btn-primary" onClick={() => handleSearch()} disabled={loading}>
          {loading ? "Searching…" : "Track Ticket"}
          <Search size={15} />
        </button>
      </div>

      {error && (
        <div className="alert-banner alert-error" style={{ marginTop: "16px" }}>
          <AlertCircle size={20} />
          <div>{error}</div>
        </div>
      )}

      {emailResults.length > 1 && !ticket && (
        <div style={{ marginTop: "24px" }}>
          <h3 style={{ fontSize: "16px", fontWeight: 700, color: "#fff", marginBottom: "12px" }}>
            Multiple Tickets Found for {query} ({emailResults.length})
          </h3>
          <div className="ticket-grid">
            {emailResults.map((t) => (
              <div
                key={t.id}
                className="ticket-card"
                onClick={() => setTicket(t)}
                style={{ cursor: "pointer" }}
              >
                <div className="ticket-card-header">
                  <div>
                    <span className="ticket-num">{t.ticketNumber}</span>
                    <h3 className="ticket-title">{t.title}</h3>
                  </div>
                  <span className={`status-badge status-${t.status}`}>{t.status}</span>
                </div>
                <div style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "6px" }}>
                  Project: <strong>{t.projectName || "General"}</strong> · Reported on:{" "}
                  {t.createdAt ? new Date(t.createdAt).toLocaleDateString() : ""}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {ticket && (
        <div className="ticket-form-card" style={{ marginTop: "24px" }}>
          {/* Header */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "16px", borderBottom: "1px solid var(--border-subtle)", paddingBottom: "20px" }}>
            <div>
              <div style={{ display: "flex", gap: "10px", alignItems: "center", marginBottom: "8px" }}>
                <span className="ticket-num" style={{ fontSize: "14px", padding: "4px 10px" }}>
                  {ticket.ticketNumber}
                </span>
                <span className={`status-badge status-${ticket.status}`}>
                  {ticket.status.replace("_", " ")}
                </span>
                {ticket.incidentId && (
                  <span className="ai-linked-pill">
                    <Bot size={13} /> AI Incident #{ticket.incidentId}
                  </span>
                )}
              </div>
              <h2 style={{ fontSize: "20px", fontWeight: 700, color: "#fff" }}>{ticket.title}</h2>
              <div style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "4px" }}>
                Delivered Project: <strong style={{ color: "#38bdf8" }}>{ticket.projectName || "General"}</strong> · Reported:{" "}
                {ticket.createdAt ? new Date(ticket.createdAt).toLocaleString() : ""}
              </div>
            </div>

            {emailResults.length > 1 && (
              <button
                className="btn-secondary"
                style={{ fontSize: "12px", padding: "6px 12px" }}
                onClick={() => setTicket(null)}
              >
                ← Back to List
              </button>
            )}
          </div>

          {/* Stepper Progress */}
          <div style={{ margin: "28px 0" }}>
            <div style={{ fontSize: "12px", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: "14px" }}>
              Resolution Lifecycle
            </div>
            <div className="progress-stepper">
              {STAGES.map((s, idx) => {
                const isPassed = currentStage >= idx;
                const isCurrent = currentStage === idx;
                return (
                  <div key={s.key} className={`stepper-step ${isPassed ? "completed" : ""} ${isCurrent ? "current" : ""}`}>
                    <div className="stepper-circle">
                      {isPassed ? <CheckCircle2 size={16} /> : idx + 1}
                    </div>
                    <div className="stepper-label">{s.label}</div>
                    <div className="stepper-desc">{s.desc}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Resolution Box if Resolved */}
          {ticket.status === "RESOLVED" && ticket.resolutionMessage && (
            <div className="resolution-box" style={{ marginBottom: "24px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700, fontSize: "14px", color: "#34d399", marginBottom: "6px" }}>
                <CheckCircle2 size={18} /> Verified Fix Released
              </div>
              <div>{ticket.resolutionMessage}</div>
              {ticket.resolvedAt && (
                <div style={{ fontSize: "11px", color: "#6ee7b7", marginTop: "8px" }}>
                  Resolved at: {new Date(ticket.resolvedAt).toLocaleString()}
                </div>
              )}
            </div>
          )}

          {/* Details Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "20px" }}>
            <div className="detail-box">
              <div style={{ fontSize: "11px", color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>
                Assigned Team & Developer
              </div>
              <div style={{ fontSize: "14px", fontWeight: 600, color: "#fff", marginTop: "4px" }}>
                {ticket.assigneeName ? (
                  <span style={{ color: "#38bdf8" }}>
                    {ticket.assigneeName} ({ticket.teamName || "Engineering Team"})
                  </span>
                ) : (
                  <span style={{ color: "#fbbf24", fontStyle: "italic" }}>
                    Under HR Triage (Routing in progress)
                  </span>
                )}
              </div>
            </div>

            <div className="detail-box">
              <div style={{ fontSize: "11px", color: "#64748b", textTransform: "uppercase", fontWeight: 700 }}>
                Triage Priority & Severity
              </div>
              <div style={{ fontSize: "14px", fontWeight: 600, color: "#fff", marginTop: "4px" }}>
                {ticket.priority ? (
                  <span>
                    Priority: <strong className={`priority-${ticket.priority}`}>{ticket.priority}</strong> · Severity:{" "}
                    <strong>{ticket.severity || "Standard"}</strong>
                  </span>
                ) : (
                  <span style={{ color: "#94a3b8", fontStyle: "italic" }}>Pending classification</span>
                )}
              </div>
            </div>
          </div>

          <div className="detail-section">
            <div className="detail-section-title">Description</div>
            <div className="detail-box">{ticket.description}</div>
          </div>

          {ticket.stepsToReproduce && (
            <div className="detail-section">
              <div className="detail-section-title">Steps To Reproduce</div>
              <div className="detail-box">{ticket.stepsToReproduce}</div>
            </div>
          )}

          {ticket.logs && (
            <div className="detail-section">
              <div className="detail-section-title">Logs / Stack Trace</div>
              <div className="detail-box">
                <pre>{ticket.logs}</pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
