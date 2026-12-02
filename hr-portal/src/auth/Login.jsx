import React from "react";
import { ShieldCheck, ArrowRight } from "lucide-react";
import { login } from "./auth";
import "./Auth.css";

export default function Login({ onOtp, onSignup }) {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login({ email, password });
      onOtp(email);
    } catch (err) {
      setError(err.message || "Failed to process login.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-mark">
            <ShieldCheck size={24} />
          </div>
          <div>
            <strong>CODEGUARD OPS</strong>
            <span>HR & IT OPERATIONS PORTAL</span>
          </div>
        </div>

        <h1>HR & Triage Login</h1>
        <p className="auth-sub">
          Authorized access for Company HR, IT operations, and engineering leads to triage and assign reported issues.
        </p>

        {error && <div className="auth-error">{error}</div>}

        <form className="auth-form" onSubmit={submit}>
          <label>
            HR / Triage Work Email
            <input
              required
              type="email"
              placeholder="hr.ops@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <label>
            Password
            <input
              required
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>

          <button className="auth-button" disabled={busy} type="submit">
            {busy ? "Checking credentials…" : "Continue to OTP"}
            <ArrowRight size={16} />
          </button>
        </form>

        <div className="auth-footer">
          First time HR admin?
          <button className="auth-link" type="button" onClick={onSignup}>
            Register HR account
          </button>
        </div>
      </div>
    </div>
  );
}
