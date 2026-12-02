import React from "react";
import { ShieldCheck, ArrowLeft, CheckCircle2 } from "lucide-react";
import { resendSignupOtp, verifyLoginOtp, verifySignupOtp } from "./auth";
import "./Auth.css";

export default function VerifyOtp({ email, purpose, onVerified, onBack }) {
  const [otp, setOtp] = React.useState("");
  const [error, setError] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const verify = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);

    try {
      const res = purpose === "SIGNUP" 
        ? await verifySignupOtp(email, otp) 
        : await verifyLoginOtp(email, otp);

      if (purpose === "LOGIN") {
        const role = res.role?.toUpperCase();
        if (role !== "HR") {
          throw new Error(
            `Access Denied: This portal is strictly for HR & Operations. Your role is '${role || "UNASSIGNED"}'. Please use your designated employee or developer portal.`
          );
        }
      }

      setMessage(res.message || "OTP verified successfully!");
      if (purpose === "LOGIN") {
        onVerified(res);
      } else {
        setTimeout(() => onVerified(res), 800);
      }
    } catch (err) {
      setError(err.message || "Invalid or expired OTP.");
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError("");
    try {
      await resendSignupOtp(email);
      setMessage("A new 6-digit OTP has been sent to your HR inbox.");
    } catch (err) {
      setError(err.message || "Failed to resend OTP.");
    }
  };

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <button className="auth-back" type="button" onClick={onBack}>
          <ArrowLeft size={16} /> Back
        </button>

        <div className="auth-brand">
          <div className="auth-mark">
            <ShieldCheck size={24} />
          </div>
          <div>
            <strong>CODEGUARD OPS</strong>
            <span>HR SECURITY VERIFICATION</span>
          </div>
        </div>

        <h1>{purpose === "SIGNUP" ? "Verify HR Email" : "Verify HR Login"}</h1>
        <p className="auth-sub">
          Enter the 6-digit verification code sent to <strong>{email}</strong>.
        </p>

        {error && <div className="auth-error">{error}</div>}
        {message && <div className="auth-success">{message}</div>}

        <form className="auth-form" onSubmit={verify}>
          <label>
            6-Digit OTP Code
            <input
              required
              maxLength={6}
              inputMode="numeric"
              placeholder="000000"
              style={{ letterSpacing: "0.25em", textAlign: "center", fontSize: "20px" }}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
              autoFocus
            />
          </label>

          <button className="auth-button" disabled={busy || otp.length !== 6} type="submit">
            {busy ? "Verifying…" : "Verify Code & Enter Portal"}
            <CheckCircle2 size={16} />
          </button>
        </form>

        {purpose === "SIGNUP" && (
          <div className="auth-footer">
            Didn't receive the email?
            <button className="auth-link" type="button" onClick={resend}>
              Resend code
            </button>
          </div>
        )}

        <p className="auth-note">OTP codes expire after 10 minutes.</p>
      </div>
    </div>
  );
}
