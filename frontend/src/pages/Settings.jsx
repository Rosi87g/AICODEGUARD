import React, { useState } from "react";
import {
  User, ShieldCheck, Database, LogOut
} from "lucide-react";
import { getUser } from "../auth/auth";

export default function Settings({ theme, onToggleTheme, onLogout }) {
  const [activeTab, setActiveTab] = useState("profile");
  const user = getUser() || {};

  return (
    <div className="page settings-page">
      <div className="page-header">
        <div>
          <div className="eyebrow">DEVELOPER WORKSPACE CONFIGURATION</div>
          <h1>Platform Settings & Developer Profile</h1>
          <p>
            Review your developer identity, verified employee credentials, platform service health, and session controls.
          </p>
        </div>
        <div className="live-pill">
          <span />
          SYSTEM CONNECTED
        </div>
      </div>

      <div className="settings-shell">
        {/* Navigation Tabs */}
        <aside className="settings-nav">
          <button
            className={`settings-nav-btn ${activeTab === "profile" ? "active" : ""}`}
            onClick={() => setActiveTab("profile")}
          >
            <User size={16} />
            <span>Developer Profile</span>
          </button>

          <button
            className={`settings-nav-btn ${activeTab === "system" ? "active" : ""}`}
            onClick={() => setActiveTab("system")}
          >
            <Database size={16} />
            <span>System Diagnostics & Session</span>
          </button>
        </aside>

        {/* Tab Content */}
        <div className="settings-content">
          {/* TAB 1: DEVELOPER PROFILE (READ-ONLY) */}
          {activeTab === "profile" && (
            <div className="settings-section">
              <div className="glass-card profile-hero-card">
                <div className="profile-hero-left">
                  <div className="profile-avatar-large">
                    {user.name ? user.name[0].toUpperCase() : "D"}
                  </div>
                  <div>
                    <h2 className="profile-hero-name">{user.name || "Developer"}</h2>
                    <div className="profile-hero-email">{user.email || "developer@company.com"}</div>
                    <div className="profile-badge-row">
                      <span className="role-chip developer-chip">
                        <ShieldCheck size={12} /> {user.role || "DEVELOPER"}
                      </span>
                      <span className="code-chip">
                        {user.employeeCode || "EMP-DEV"}
                      </span>
                      <span className="status-chip active-chip">
                        Active & Verified
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="glass-card">
                <h3 className="section-title">Developer Account Information</h3>
                <p className="section-desc">
                  Verified platform credentials assigned to your enterprise developer workstation.
                </p>

                <div className="settings-form-grid" style={{ marginTop: "16px" }}>
                  <div className="form-group">
                    <label>Full Display Name</label>
                    <input
                      className="glass-input readonly-input"
                      value={user.name || "Developer"}
                      readOnly
                    />
                  </div>

                  <div className="form-group">
                    <label>Work Email Address</label>
                    <input
                      className="glass-input readonly-input"
                      value={user.email || "developer@company.com"}
                      readOnly
                    />
                  </div>

                  <div className="form-group">
                    <label>Employee / Staff ID</label>
                    <input
                      className="glass-input readonly-input"
                      value={user.employeeCode || "EMP-DEV"}
                      readOnly
                    />
                  </div>

                  <div className="form-group">
                    <label>Assigned Engineering Department</label>
                    <input
                      className="glass-input readonly-input"
                      value="Platform & Systems Engineering"
                      readOnly
                    />
                  </div>

                  <div className="form-group">
                    <label>Assigned Role Tier</label>
                    <input
                      className="glass-input readonly-input"
                      value={user.role ? `${user.role} (Code Review & Issue Resolution)` : "DEVELOPER (Code Review & Issue Resolution)"}
                      readOnly
                    />
                  </div>

                  <div className="form-group">
                    <label>Workstation Authorization</label>
                    <input
                      className="glass-input readonly-input"
                      value="Enterprise Verified · L3 Sandbox Access"
                      readOnly
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: SYSTEM DIAGNOSTICS & SESSION */}
          {activeTab === "system" && (
            <div className="settings-section">
              <div className="glass-card">
                <h3 className="section-title">Service Health & Integration Status</h3>
                <p className="section-desc">
                  Live operational connectivity status across internal microservices and federated portals.
                </p>

                <div className="service-health-grid" style={{ marginTop: "16px" }}>
                  <div className="health-card">
                    <div className="health-card-top">
                      <span className="health-dot live-dot" />
                      <strong>Spring Boot Backend API</strong>
                    </div>
                    <span className="health-service-desc">Core REST Microservice</span>
                    <span className="health-status">Online · PostgreSQL Connected</span>
                  </div>

                  <div className="health-card">
                    <div className="health-card-top">
                      <span className="health-dot live-dot" />
                      <strong>Python Agent Service Engine</strong>
                    </div>
                    <span className="health-service-desc">Autonomous Multi-Agent Runtime</span>
                    <span className="health-status">Online · 6 Diagnostic Agents Ready</span>
                  </div>

                  <div className="health-card">
                    <div className="health-card-top">
                      <span className="health-dot live-dot" />
                      <strong>Customer & QA Support Desk</strong>
                    </div>
                    <span className="health-service-desc">Public Ticket Ingestion Gateway</span>
                    <span className="health-status">Active · Operational</span>
                  </div>

                  <div className="health-card">
                    <div className="health-card-top">
                      <span className="health-dot live-dot" />
                      <strong>Company HR Triage Portal</strong>
                    </div>
                    <span className="health-service-desc">Internal Operations & Assignment</span>
                    <span className="health-status">Active · Operational</span>
                  </div>
                </div>
              </div>

              <div className="glass-card danger-glass-card">
                <h3 className="section-title text-danger">Session Management</h3>
                <p className="section-desc">
                  Sign out of your developer session or reset local storage caches on this workstation.
                </p>

                <div className="danger-actions">
                  <button
                    className="btn-glass"
                    onClick={() => {
                      if (window.confirm("Clear all locally cached ticket filters and preferences?")) {
                        localStorage.removeItem("cg_ai_model");
                        localStorage.removeItem("cg_confidence");
                        alert("Cache cleared successfully.");
                      }
                    }}
                  >
                    Clear Local Cache
                  </button>

                  <button className="btn-danger-glass" onClick={onLogout}>
                    <LogOut size={16} /> Sign Out of CodeGuard
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
