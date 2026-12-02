import React from "react";
import { Ticket, ArrowRight } from "lucide-react";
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
            <Ticket size={24} />
          </div>
          <div>
            <strong>CODEGUARD DESK</strong>
            <span>EMPLOYEE TICKET PORTAL</span>
          </div>
        </div>

        <h1>Employee Login</h1>
        <p className="auth-sub">
          Log in with your company employee credentials to raise software issues or track submitted tickets.
        </p>

        {error && <div className="auth-error">{error}</div>}

        <form className="auth-form" onSubmit={submit}>
          <label>
            Work Email
            <input
              required
              type="email"
              placeholder="employee@company.com"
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
          New employee?
          <button className="auth-link" type="button" onClick={onSignup}>
            Create employee account
          </button>
        </div>
      </div>
    </div>
  );
}
