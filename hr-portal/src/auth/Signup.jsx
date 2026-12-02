import React from "react";
import { ShieldCheck, ArrowRight } from "lucide-react";
import { signup } from "./auth";
import "./Auth.css";

export default function Signup({ onOtp, onLogin }) {
  const [form, setForm] = React.useState({
    name: "",
    employeeCode: "",
    email: "",
    password: "",
  });
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const update = (field, val) => setForm((prev) => ({ ...prev, [field]: val }));

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await signup({
        name: form.name,
        employeeId: form.employeeCode,
        email: form.email,
        password: form.password,
      });
      onOtp(form.email);
    } catch (err) {
      setError(err.message || "Failed to register HR account.");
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
            <span>HR ACCOUNT REGISTRATION</span>
          </div>
        </div>

        <h1>Register HR / Ops Account</h1>
        <p className="auth-sub">
          Create an administrative account to triage submitted tickets and route incidents to engineering teams.
        </p>

        {error && <div className="auth-error">{error}</div>}

        <form className="auth-form" onSubmit={submit}>
          <label>
            Full Name
            <input
              required
              placeholder="e.g. Robert Smith"
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
            />
          </label>

          <label>
            HR / Staff ID
            <input
              required
              placeholder="HR-501"
              value={form.employeeCode}
              onChange={(e) => update("employeeCode", e.target.value)}
            />
          </label>

          <label>
            Work Email
            <input
              required
              type="email"
              placeholder="hr.ops@company.com"
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
            />
          </label>

          <label>
            Password
            <input
              required
              type="password"
              minLength={8}
              placeholder="Minimum 8 characters"
              value={form.password}
              onChange={(e) => update("password", e.target.value)}
            />
          </label>

          <button className="auth-button" disabled={busy} type="submit">
            {busy ? "Sending Verification OTP…" : "Register HR Account"}
            <ArrowRight size={16} />
          </button>
        </form>

        <div className="auth-footer">
          Already an HR member?
          <button className="auth-link" type="button" onClick={onLogin}>
            Sign in
          </button>
        </div>
      </div>
    </div>
  );
}
