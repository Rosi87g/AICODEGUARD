import React from "react";
import { ShieldCheck } from "lucide-react";
import { login } from "./auth";
import "./Auth.css";

export default function Login({ onOtp, onSignup }) {
 const [email,setEmail]=React.useState("");const [password,setPassword]=React.useState("");const [error,setError]=React.useState("");const [busy,setBusy]=React.useState(false);
 const submit=async e=>{e.preventDefault();setError("");setBusy(true);try{await login({email,password});onOtp(email)}catch(err){setError(err.message)}finally{setBusy(false)}};
 return <div className="auth-screen"><div className="auth-card">
  <div className="auth-brand"><div className="auth-mark"><ShieldCheck size={22}/></div><div><strong>AI CODEGUARD</strong><span>DEVELOPER PORTAL</span></div></div>
  <h1>Welcome back</h1><p className="auth-sub">Login with your work email and password. A login OTP will be sent after your password is verified.</p>
  {error&&<div className="auth-error">{error}</div>}
  <form className="auth-form" onSubmit={submit}><label>Work email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input required type="password" value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="auth-button" disabled={busy}>{busy?"Checking…":"Continue to OTP"}</button></form>
  <div className="auth-footer">First time here? <button className="auth-link" onClick={onSignup}>Create account</button></div>
 </div></div>;
}
