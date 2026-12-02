import React from "react";
import { LifeBuoy, PlusCircle, Search, Clock, ShieldCheck } from "lucide-react";

export default function Navbar({ activeTab, onSelectTab, recentCount }) {
  return (
    <header className="portal-navbar">
      <div className="nav-brand">
        <div className="nav-mark">
          <LifeBuoy size={22} />
        </div>
        <div>
          <div className="nav-title">CODEGUARD SUPPORT DESK</div>
          <div className="nav-subtitle">CUSTOMER & QA DEFECT REPORTING</div>
        </div>
      </div>

      <nav className="nav-tabs">
        <button
          className={`nav-tab ${activeTab === "report" ? "active" : ""}`}
          onClick={() => onSelectTab("report")}
        >
          <PlusCircle size={16} />
          Report an Issue
        </button>

        <button
          className={`nav-tab ${activeTab === "track" ? "active" : ""}`}
          onClick={() => onSelectTab("track")}
        >
          <Search size={16} />
          Track by Ticket #
        </button>

        <button
          className={`nav-tab ${activeTab === "history" ? "active" : ""}`}
          onClick={() => onSelectTab("history")}
        >
          <Clock size={16} />
          My Submissions {recentCount > 0 && <span className="tab-counter">{recentCount}</span>}
        </button>
      </nav>

      <div className="client-badge">
        <ShieldCheck size={16} color="#38bdf8" />
        <span>Direct Engineering Channel</span>
      </div>
    </header>
  );
}
