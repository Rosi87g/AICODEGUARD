import { Component, useEffect, useState } from "react";
import Dashboard from "./pages/Dashboard";
import Incidents from "./pages/Incidents";
import IncidentDetails from "./pages/IncidentDetails";
import Projects from "./pages/Projects";
import AgentRuntime from "./pages/AgentRuntime";
import Activity from "./pages/Activity";
import MyTickets from "./pages/MyTickets";
import Settings from "./pages/Settings";
import Sidebar from "./components/Sidebar";
import Topbar from "./components/Topbar";
import Login from "./auth/Login";
import Signup from "./auth/Signup";
import VerifyOtp from "./auth/VerifyOtp";
import { getToken, getUser, saveAuth, clearAuth } from "./auth/auth";

class PageErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }
  render() {
    if (this.state.error) {
      return (
        <div className="page">
          <div className="error-banner" style={{ marginBottom: "14px" }}>
            <strong>Page render error:</strong> {this.state.error?.message || String(this.state.error)}
          </div>
          <button className="secondary-button" onClick={() => { this.setState({ error: null }); this.props.onRecover?.(); }}>
            Back to Dashboard
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function Auth(){
 const [mode,setMode]=useState("login"); const [email,setEmail]=useState("");
 if(mode==="signup") return <Signup onLogin={()=>setMode("login")} onOtp={e=>{setEmail(e);setMode("signup-otp")}}/>;
 if(mode==="signup-otp") return <VerifyOtp email={email} purpose="SIGNUP" onBack={()=>setMode("signup")} onVerified={()=>setMode("login")}/>;
 if(mode==="login-otp") return <VerifyOtp email={email} purpose="LOGIN" onBack={()=>setMode("login")} onVerified={r=>{saveAuth(r);window.location.reload()}}/>;
 return <Login onSignup={()=>setMode("signup")} onOtp={e=>{setEmail(e);setMode("login-otp")}}/>;
}

function App(){
 const [authed,setAuthed]=useState(!!getToken()); const [page,setPage]=useState("dashboard"); const [selectedIncident,setSelectedIncident]=useState(null);
 const [theme,setTheme]=useState(()=>localStorage.getItem("codeguard-theme")||"dark");
 useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem("codeguard-theme",theme)},[theme]);
 useEffect(()=>{if(getToken()&&!getUser()) clearAuth()},[]);
 const openIncident=incident=>{setSelectedIncident(incident);setPage("details")}; const go=next=>{setSelectedIncident(null);setPage(next)};
 if(!authed) return <Auth/>;
 const logout=()=>{clearAuth();setAuthed(false)};
 return <div className="app-shell">
   <Sidebar page={page} onDashboard={()=>go("dashboard")} onIncidents={()=>go("incidents")} onProjects={()=>go("projects")} onRuntime={()=>go("runtime")} onActivity={()=>go("activity")} onTickets={()=>go("tickets")} onSettings={()=>go("settings")} />
   <main className="main-content">
     <Topbar theme={theme} onToggleTheme={()=>setTheme(theme==="dark"?"light":"dark")} onLogout={logout} onSettings={()=>go("settings")}/>
     <PageErrorBoundary resetKey={`${page}-${selectedIncident?.id || ""}`} onRecover={()=>go("dashboard")}>
       {page==="dashboard"&&<Dashboard onOpenIncident={openIncident}/>}
       {page==="tickets"&&<MyTickets onOpenIncident={openIncident}/>}
       {page==="incidents"&&<Incidents onOpenIncident={openIncident}/>}
       {page==="projects"&&<Projects/>}
       {page==="runtime"&&<AgentRuntime/>}
       {page==="activity"&&<Activity onOpenIncident={openIncident}/>}
       {page==="settings"&&<Settings theme={theme} onToggleTheme={()=>setTheme(theme==="dark"?"light":"dark")} onLogout={logout}/>}
       {page==="details"&&selectedIncident&&<IncidentDetails incident={selectedIncident} onBack={()=>go("incidents")}/>}
     </PageErrorBoundary>
   </main>
 </div>;
}
export default App;
