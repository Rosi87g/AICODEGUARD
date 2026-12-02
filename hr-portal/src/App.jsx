import React, { useEffect, useState } from "react";
import { getToken, getUser, clearAuth, saveAuth } from "./auth/auth";
import Login from "./auth/Login";
import Signup from "./auth/Signup";
import VerifyOtp from "./auth/VerifyOtp";
import HrNavbar from "./components/HrNavbar";
import Dashboard from "./pages/Dashboard";
import TicketQueue from "./pages/TicketQueue";
import Organization from "./pages/Organization";
import TriageModal from "./components/TriageModal";
import AssignModal from "./components/AssignModal";
import { getTickets, getTeams, getEmployees, getProjects } from "./api/hrApi";
import "./styles/hr.css";

function PortalAuth() {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");

  if (mode === "signup") {
    return (
      <Signup
        onLogin={() => setMode("login")}
        onOtp={(em) => {
          setEmail(em);
          setMode("signup-otp");
        }}
      />
    );
  }

  if (mode === "signup-otp") {
    return (
      <VerifyOtp
        email={email}
        purpose="SIGNUP"
        onBack={() => setMode("signup")}
        onVerified={() => setMode("login")}
      />
    );
  }

  if (mode === "login-otp") {
    return (
      <VerifyOtp
        email={email}
        purpose="LOGIN"
        onBack={() => setMode("login")}
        onVerified={(res) => {
          saveAuth(res);
          window.location.reload();
        }}
      />
    );
  }

  return (
    <Login
      onSignup={() => setMode("signup")}
      onOtp={(em) => {
        setEmail(em);
        setMode("login-otp");
      }}
    />
  );
}

export default function App() {
  const [authed, setAuthed] = useState(!!getToken());
  const [tab, setTab] = useState(() => sessionStorage.getItem("hr-portal-tab") || "dashboard");

  const [tickets, setTickets] = useState([]);
  const [teams, setTeams] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(false);

  const [triageTicketTarget, setTriageTicketTarget] = useState(null);
  const [assignTicketTarget, setAssignTicketTarget] = useState(null);
  const [detailTicketTarget, setDetailTicketTarget] = useState(null);

  useEffect(() => {
    if (getToken() && !getUser()) {
      clearAuth();
      setAuthed(false);
    }
  }, []);

  const loadData = async () => {
    if (!getToken()) return;
    setLoading(true);
    try {
      const [tData, tmData, empData, pData] = await Promise.all([
        getTickets(),
        getTeams(),
        getEmployees(),
        getProjects(),
      ]);
      setTickets(tData || []);
      setTeams(tmData || []);
      setEmployees(empData || []);
      setProjects(pData || []);
    } catch (err) {
      console.error("Failed to load HR portal data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authed) {
      loadData();
    }
  }, [authed]);

  const handleLogout = () => {
    clearAuth();
    sessionStorage.removeItem("hr-portal-tab");
    setAuthed(false);
  };

  useEffect(() => {
    sessionStorage.setItem("hr-portal-tab", tab);
  }, [tab]);

  const handleTicketUpdated = (updated) => {
    setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    loadData();
  };

  if (!authed) {
    return <PortalAuth />;
  }

  return (
    <div className="hr-shell">
      <HrNavbar activeTab={tab} onSelectTab={setTab} onLogout={handleLogout} />

      <main className="hr-content">
        {tab === "dashboard" && (
          <Dashboard
            tickets={tickets}
            loading={loading}
            onRefresh={loadData}
            onNavigateQueue={() => setTab("queue")}
            onOpenTriage={(t) => setTriageTicketTarget(t)}
            onOpenAssign={(t) => setAssignTicketTarget(t)}
          />
        )}

        {tab === "queue" && (
          <TicketQueue
            tickets={tickets}
            loading={loading}
            onRefresh={loadData}
            onOpenTriage={(t) => setTriageTicketTarget(t)}
            onOpenAssign={(t) => setAssignTicketTarget(t)}
            onSelectTicket={(t) => setDetailTicketTarget(t)}
          />
        )}

        {tab === "org" && (
          <Organization
            teams={teams}
            employees={employees}
            tickets={tickets}
            onRefresh={loadData}
          />
        )}
      </main>

      {triageTicketTarget && (
        <TriageModal
          ticket={triageTicketTarget}
          projects={projects}
          onClose={() => setTriageTicketTarget(null)}
          onTriaged={handleTicketUpdated}
        />
      )}

      {assignTicketTarget && (
        <AssignModal
          ticket={assignTicketTarget}
          teams={teams}
          employees={employees}
          onClose={() => setAssignTicketTarget(null)}
          onAssigned={handleTicketUpdated}
        />
      )}

      {detailTicketTarget && (
        <div className="modal-overlay" onClick={() => setDetailTicketTarget(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span className="ticket-num-badge">{detailTicketTarget.ticketNumber}</span>
                <h2 style={{ fontSize: "18px", fontWeight: 700, color: "#fff", marginTop: "4px" }}>
                  {detailTicketTarget.title}
                </h2>
              </div>
              <button className="modal-close" onClick={() => setDetailTicketTarget(null)}>✕</button>
            </div>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
              <span className={`badge badge-${detailTicketTarget.status}`}>{detailTicketTarget.status}</span>
              {detailTicketTarget.priority && (
                <span className={`priority-${detailTicketTarget.priority}`} style={{ fontSize: "11px", fontWeight: 700, padding: "2px 8px", background: "#1c233c", borderRadius: "6px" }}>
                  Priority: {detailTicketTarget.priority}
                </span>
              )}
              {detailTicketTarget.severity && (
                <span style={{ fontSize: "11px", color: "#fbbf24", padding: "2px 8px", background: "#1c233c", borderRadius: "6px" }}>
                  Severity: {detailTicketTarget.severity}
                </span>
              )}
            </div>

            <div className="form-row">
              <label>Description</label>
              <div style={{ background: "#090e1a", padding: "12px", borderRadius: "8px", fontSize: "13px", color: "#cbd5e1" }}>
                {detailTicketTarget.description}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
              <div className="form-row">
                <label>Reporter</label>
                <div style={{ background: "#090e1a", padding: "10px", borderRadius: "8px", fontSize: "13px" }}>
                  {detailTicketTarget.reporterName} ({detailTicketTarget.reporterEmail})
                </div>
              </div>
              <div className="form-row">
                <label>Assigned Engineer</label>
                <div style={{ background: "#090e1a", padding: "10px", borderRadius: "8px", fontSize: "13px", color: "#38bdf8" }}>
                  {detailTicketTarget.assigneeName ? `${detailTicketTarget.assigneeName} (${detailTicketTarget.teamName})` : "Unassigned"}
                </div>
              </div>
            </div>

            {detailTicketTarget.logs && (
              <div className="form-row">
                <label>Logs / Stack Trace</label>
                <pre style={{ background: "#090e1a", padding: "12px", borderRadius: "8px", fontSize: "12px", fontFamily: "JetBrains Mono, monospace", color: "#e2e8f0", overflowX: "auto" }}>
                  {detailTicketTarget.logs}
                </pre>
              </div>
            )}

            {detailTicketTarget.resolutionMessage && (
              <div className="form-row">
                <label style={{ color: "#34d399" }}>AI CodeGuard Resolution</label>
                <div style={{ background: "rgba(16, 185, 129, 0.1)", border: "1px solid rgba(16, 185, 129, 0.3)", padding: "12px", borderRadius: "8px", color: "#a7f3d0", fontSize: "13px" }}>
                  {detailTicketTarget.resolutionMessage}
                </div>
              </div>
            )}

            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => setDetailTicketTarget(null)}>Close</button>
              {detailTicketTarget.status === "NEW" && (
                <button
                  className="btn-purple"
                  onClick={() => {
                    const t = detailTicketTarget;
                    setDetailTicketTarget(null);
                    setTriageTicketTarget(t);
                  }}
                >
                  Triage This Issue
                </button>
              )}
              {detailTicketTarget.status === "TRIAGED" && (
                <button
                  className="btn-purple"
                  onClick={() => {
                    const t = detailTicketTarget;
                    setDetailTicketTarget(null);
                    setAssignTicketTarget(t);
                  }}
                >
                  Assign To Engineer
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
