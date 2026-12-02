import React from "react";
import { ShieldCheck } from "lucide-react";
import { signup } from "./auth";
import "./Auth.css";

export default function Signup({ onOtp, onLogin }) {
  const [form, setForm] = React.useState({
    name: "",
    employeeCode: "",
    email: "",
    password: "",
    role: "DEVELOPER",
  });

  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const update = (field, value) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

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
        role: form.role,
      });

      onOtp(form.email);
    } catch (err) {
      setError(err.message || "Signup failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      <div className="auth-card">

        <div className="auth-brand">
          <div className="auth-mark">
            <ShieldCheck size={22} />
          </div>

          <div>
            <strong>AI CODEGUARD</strong>
            <span>DEVELOPER PORTAL</span>
          </div>
        </div>

        <h1>Create account</h1>

        <p className="auth-sub">
          Register your work account. We will send a 6-digit OTP to verify
          your email.
        </p>

        {error && (
          <div className="auth-error">
            {error}
          </div>
        )}

        <form className="auth-form" onSubmit={submit}>

          <label>
            Full name
            <input
              required
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
              placeholder="Enter your full name"
            />
          </label>

          <label>
            Employee ID
            <input
              required
              value={form.employeeCode}
              onChange={(e) => update("employeeCode", e.target.value)}
              placeholder="EMP-1001"
            />
          </label>

          <label>
            Work email
            <input
              required
              type="email"
              value={form.email}
              onChange={(e) => update("email", e.target.value)}
              placeholder="you@company.com"
            />
          </label>

          <label>
            Password
            <input
              required
              minLength={8}
              type="password"
              value={form.password}
              onChange={(e) => update("password", e.target.value)}
              placeholder="Minimum 8 characters"
            />
          </label>

          <button
            className="auth-button"
            disabled={busy}
            type="submit"
          >
            {busy ? "Sending OTP…" : "Create account & send OTP"}
          </button>

        </form>

        <div className="auth-footer">
          Already registered?{" "}
          <button
            type="button"
            className="auth-link"
            onClick={onLogin}
          >
            Login
          </button>
        </div>

      </div>
    </div>
  );
}