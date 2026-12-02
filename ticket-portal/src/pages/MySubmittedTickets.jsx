import React, { useEffect, useState } from "react";
import { RefreshCw, Clock, FolderGit2, AlertCircle, Bot, Inbox, CheckCircle2 } from "lucide-react";
import { getMySubmittedTickets } from "../api/ticketApi";
import TicketDetailModal from "../components/TicketDetailModal";

export default function MySubmittedTickets() {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedTicket, setSelectedTicket] = useState(null);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getMySubmittedTickets();
      setTickets(data || []);
    } catch (err) {
      setError(err.message || "Failed to load submitted tickets.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filteredTickets = tickets.filter((t) => {
    if (statusFilter === "ALL") return true;
    return t.status === statusFilter;
  });

  return (
    <div>
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "16px" }}>
        <div>
          <div className="page-tag">TRACKING WORKFLOW</div>
          <h1 className="page-title">My Submitted Tickets</h1>
          <p className="page-desc">
            Monitor the live status of issues you reported as they get triaged by HR and assigned to Engineering.
          </p>
        </div>

        <button className="btn-primary" onClick={load} disabled={loading} style={{ padding: "8px 16px", fontSize: "13px" }}>
          <RefreshCw size={14} className={loading ? "spin" : ""} /> Refresh
        </button>
      </div>

      <div className="filter-bar">
        <div className="filter-pills">
          {["ALL", "NEW", "TRIAGED", "ASSIGNED", "IN_PROGRESS", "RESOLVED"].map((status) => (
            <button
              key={status}
              className={`filter-pill ${statusFilter === status ? "active" : ""}`}
              onClick={() => setStatusFilter(status)}
            >
              {status === "ALL" ? `All (${tickets.length})` : status.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="alert-banner alert-error">
          <AlertCircle size={20} />
          <div>{error}</div>
        </div>
      )}

      {loading ? (
        <div className="empty-state">
          <RefreshCw size={28} className="spin" />
          <h3>Loading your tickets…</h3>
        </div>
      ) : filteredTickets.length === 0 ? (
        <div className="empty-state">
          <Inbox size={36} />
          <h3>No tickets found</h3>
          <p>
            {statusFilter === "ALL"
              ? "You haven't submitted any tickets yet. Click 'Raise Ticket' to create one."
              : `No tickets with status '${statusFilter}'.`}
          </p>
        </div>
      ) : (
        <div className="ticket-grid">
          {filteredTickets.map((t) => (
            <article
              key={t.id}
              className="ticket-card"
              onClick={() => setSelectedTicket(t)}
            >
              <div className="ticket-card-header">
                <div>
                  <span className="ticket-num">{t.ticketNumber}</span>
                  <h3 className="ticket-title">{t.title}</h3>
                </div>
                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  {t.incidentId && (
                    <span className="ai-linked-pill" title="AI CodeGuard investigation active">
                      <Bot size={13} /> AI Linked
                    </span>
                  )}
                  <span className={`status-badge status-${t.status}`}>
                    {t.status}
                  </span>
                </div>
              </div>

              <p className="ticket-desc">{t.description}</p>

              <div className="ticket-meta-row">
                <div className="ticket-meta-item">
                  <FolderGit2 size={14} />
                  <span>{t.projectName || "General Project"}</span>
                </div>

                <div className="ticket-meta-item">
                  <Clock size={14} />
                  <span>{t.createdAt ? new Date(t.createdAt).toLocaleDateString() : ""}</span>
                </div>

                {t.assigneeName ? (
                  <div className="ticket-meta-item" style={{ color: "#38bdf8" }}>
                    Assigned: <strong>{t.assigneeName}</strong> ({t.teamName || "Engineering"})
                  </div>
                ) : (
                  <div className="ticket-meta-item" style={{ color: "#94a3b8" }}>
                    Pending HR Triage & Assignment
                  </div>
                )}

                {t.status === "RESOLVED" && (
                  <div className="ticket-meta-item" style={{ color: "#34d399", marginLeft: "auto" }}>
                    <CheckCircle2 size={14} /> Resolved
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {selectedTicket && (
        <TicketDetailModal
          ticket={selectedTicket}
          onClose={() => setSelectedTicket(null)}
        />
      )}
    </div>
  );
}
