import {Activity,AlertCircle,FolderGit2,LayoutDashboard,Settings,ShieldCheck,Terminal,Ticket,User} from "lucide-react";
import { getUser } from "../auth/auth";

function Sidebar({page,onDashboard,onIncidents,onProjects,onRuntime,onActivity,onTickets,onSettings}){
  const user = getUser() || {};
  return <aside className="sidebar">
    <div className="brand">
      <div className="brand-mark"><ShieldCheck size={20}/></div>
      <div>
        <div className="brand-name">CODEGUARD</div>
        <div className="brand-subtitle">AI SOFTWARE INCIDENT RESOLUTION</div>
      </div>
    </div>
    <div className="nav-section">
      <div className="nav-label">WORKSPACE</div>
      <button className={`nav-item ${page==="dashboard"?"active":""}`} onClick={onDashboard}><LayoutDashboard size={17}/>Dashboard</button>
      <button className={`nav-item ${page==="tickets"?"active":""}`} onClick={onTickets}><Ticket size={17}/>My Tickets</button>
      <button className={`nav-item ${page==="incidents"||page==="details"?"active":""}`} onClick={onIncidents}><AlertCircle size={17}/>AI Incidents</button>
      <button className={`nav-item ${page==="projects"?"active":""}`} onClick={onProjects}><FolderGit2 size={17}/>Projects</button>
      <button className={`nav-item ${page==="activity"?"active":""}`} onClick={onActivity}><Activity size={17}/>Activity</button>
    </div>
    <div className="nav-section">
      <div className="nav-label">RUNTIME & SYSTEM</div>
      <button className={`nav-item ${page==="runtime"?"active":""}`} onClick={onRuntime}><Terminal size={17}/>Agent Runtime</button>
      <button className={`nav-item ${page==="settings"?"active":""}`} onClick={onSettings}><Settings size={17}/>Settings</button>
    </div>
    <div className="sidebar-bottom">
      <div className="sidebar-user-card" onClick={onSettings} title="Open Developer Profile & Settings">
        <div className="sidebar-user-avatar">
          {user.name ? user.name[0].toUpperCase() : "D"}
        </div>
        <div className="sidebar-user-info">
          <div className="sidebar-user-name">{user.name || "Developer"}</div>
          <div className="sidebar-user-code">{user.employeeCode || "DEVELOPER"}</div>
        </div>
      </div>
      <div className="system-status">
        <span className="status-dot"/>
        <div>
          <div className="status-title">SYSTEM OPERATIONAL</div>
          <div className="status-text">Spring Boot · Agent Runtime</div>
        </div>
      </div>
      <div className="version">CODEGUARD / 1.0.0</div>
    </div>
  </aside>;
}
export default Sidebar;
