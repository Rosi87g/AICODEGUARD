import React from "react";
import { ShieldCheck } from "lucide-react";
import { resendSignupOtp, verifyLoginOtp, verifySignupOtp } from "./auth";
import "./Auth.css";

export default function VerifyOtp({ email, purpose, onVerified, onBack }) {
 const [otp,setOtp]=React.useState(""); const [error,setError]=React.useState(""); const [message,setMessage]=React.useState(""); const [busy,setBusy]=React.useState(false);
 const verify=async e=>{e.preventDefault();setError("");setBusy(true);try{const r=purpose==="SIGNUP"?await verifySignupOtp(email,otp):await verifyLoginOtp(email,otp);setMessage(r.message);if(purpose==="LOGIN")onVerified(r);else setTimeout(()=>onVerified(r),700)}catch(err){setError(err.message)}finally{setBusy(false)}};
 const resend=async()=>{setError("");try{await resendSignupOtp(email);setMessage("A new OTP was sent.")}catch(err){setError(err.message)}};
 return <div className="auth-screen"><div className="auth-card">
  <div className="auth-brand"><div className="auth-mark"><ShieldCheck size={22}/></div><div><strong>AI CODEGUARD</strong><span>SECURE VERIFICATION</span></div></div>
  <button className="auth-back" onClick={onBack}>← Back</button><h1>{purpose==="SIGNUP"?"Verify your email":"Verify login"}</h1>
  <p className="auth-sub">Enter the 6-digit code sent to <strong>{email}</strong>.</p>
  {error&&<div className="auth-error">{error}</div>}{message&&<div className="auth-success">{message}</div>}
  <form className="auth-form" onSubmit={verify}><label>6-digit OTP<input required maxLength={6} inputMode="numeric" value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} autoFocus/></label><button className="auth-button" disabled={busy||otp.length!==6}>{busy?"Verifying…":"Verify OTP"}</button></form>
  {purpose==="SIGNUP"&&<div className="auth-footer"><button className="auth-link" onClick={resend}>Resend OTP</button></div>}
  <p className="auth-note">OTP expires after 10 minutes.</p>
 </div></div>;
}
