import React, { useState, useEffect } from "react";
import { Clock, FolderGit2, Bot, CheckCircle2, Search, ArrowRight, Trash2 } from "lucide-react";
import { trackTicketByNumber } from "../api/ticketApi";

export default function MyHistory({ onTrackTicket }) {
  const [tickets, setTickets] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  const loadLocalTickets = () => {
    try {
      const stored = JSON.parse(localStorage.getItem("customer_reported_tickets") || "[]");
      setTickets(stored);
    } catch (e) {
      setTickets([]);
    }
  };

  useEffect(() => {
    loadLocalTickets();
  }, []);

  const refreshAllStatuses = async () => {
    if (tickets.length === 0) return;
    setRefreshing(true);
    try {
      const updated = await Promise.all(
        tickets.map(async (t) => {
          try {
            return await trackTicketByNumber(t.ticketNumber);
          } catch {
            return t;
          }
        })
      );
      setTickets(updated);
      localStorage.setItem("customer_reported_tickets", JSON.stringify(updated));
    } catch (e) {
    } finally {
      setRefreshing(false);
    }
  };

  const clearHistory = () => {
    if (window.confirm("Clear your local submission history?")) {
      localStorage.removeItem("customer_reported_tickets");
      setTickets([]);
    }
  };

  return (
    <div>
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "16px" }}>
        <div>
          <div className="page-tag">CLIENT ACTIVITY</div>
          <h1 className="page-title">My Reported Issues</h1>
          <p className="page-desc">
            Issues reported from this browser. Click any ticket to inspect real-time triage, engineering assignment, and fix status.
          </p>
        </div>

        {tickets.length > 0 && (
          <div style={{ display: "flex", gap: "10px" }}>
            <button className="btn-secondary" onClick={refreshAllStatuses} disabled={refreshing}>
              {refreshing ? "Refreshing…" : "Refresh Status"}
            </button>
            <button className="btn-secondary" style={{ color: "#f87171" }} onClick={clearHistory}>
              <Trash2 size={14} /> Clear
            </button>
          </div>
        )}
      </div>

      {tickets.length === 0 ? (
        <div className="empty-state">
          <Clock size={36} />
          <h3>No issues reported yet</h3>
          <p>When you submit bug reports, they will appear here automatically for one-click status tracking.</p>
        </div>
      ) : (
        <div className="ticket-grid">
          {tickets.map((t) => (
            <article
              key={t.id || t.ticketNumber}
              className="ticket-card"
              onClick={() => onTrackTicket(t.ticketNumber)}
            >
              <div className="ticket-card-header">
                <div>
                  <span className="ticket-num">{t.ticketNumber}</span>
                  <h3 className="ticket-title">{t.title}</h3>
                </div>
                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  {t.incidentId && (
                    <span className="ai-linked-pill">
                      <Bot size={13} /> AI Linked
                    </span>
                  )}
                  <span className={`status-badge status-${t.status}`}>
                    {t.status?.replace("_", " ")}
                  </span>
                </div>
              </div>

              <p className="ticket-desc">{t.description}</p>

              <div className="ticket-meta-row">
                <div className="ticket-meta-item">
                  <FolderGit2 size={14} />
                  <span>{t.projectName || "Delivered Project"}</span>
                </div>

                <div className="ticket-meta-item">
                  <Clock size={14} />
                  <span>{t.createdAt ? new Date(t.createdAt).toLocaleDateString() : "Just now"}</span>
                </div>

                <div className="ticket-meta-item" style={{ marginLeft: "auto", color: "#38bdf8", fontWeight: 600 }}>
                  Track Live Status <ArrowRight size={13} />
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
