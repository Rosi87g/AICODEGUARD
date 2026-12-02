import React from "react";
import { ShieldCheck, LayoutDashboard, Inbox, Building2, LogOut } from "lucide-react";
import { getUser } from "../auth/auth";

export default function HrNavbar({ activeTab, onSelectTab, onLogout }) {
  const user = getUser();

  return (
    <header className="hr-navbar">
      <div className="nav-brand">
        <div className="nav-mark">
          <ShieldCheck size={22} />
        </div>
        <div>
          <div className="nav-title">CODEGUARD OPS</div>
          <div className="nav-subtitle">HR & IT TRIAGE MANAGEMENT</div>
        </div>
      </div>

      <nav className="nav-tabs">
        <button
          className={`nav-tab ${activeTab === "dashboard" ? "active" : ""}`}
          onClick={() => onSelectTab("dashboard")}
        >
          <LayoutDashboard size={16} />
          Overview
        </button>
        <button
          className={`nav-tab ${activeTab === "queue" ? "active" : ""}`}
          onClick={() => onSelectTab("queue")}
        >
          <Inbox size={16} />
          Ticket Triage Desk
        </button>
        <button
          className={`nav-tab ${activeTab === "org" ? "active" : ""}`}
          onClick={() => onSelectTab("org")}
        >
          <Building2 size={16} />
          Organization Directory
        </button>
      </nav>

      <div className="nav-user">
        <div className="user-badge">
          <div className="user-avatar">
            {user?.name ? user.name[0].toUpperCase() : "H"}
          </div>
          <div>
            <div style={{ color: "#fff", fontWeight: 600, fontSize: "12px" }}>
              {user?.name || "HR Officer"}
            </div>
            <div className="user-role-chip">{user?.employeeCode || "HR OPS"}</div>
          </div>
        </div>

        <button className="logout-btn" onClick={onLogout} title="Sign Out">
          <LogOut size={14} />
          Logout
        </button>
      </div>
    </header>
  );
}
