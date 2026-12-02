import React, { useEffect, useState } from "react";
import { Send, CheckCircle2, AlertCircle, ArrowRight, FolderGit2, Info, MessageSquare } from "lucide-react";
import { getProjects, submitCustomerTicket } from "../api/ticketApi";

const CATEGORIES = [
  { value: "SOFTWARE_BUG", label: "Software Bug / Logic Defect" },
  { value: "SYSTEM_FAILURE", label: "Crash / 500 Server Error" },
  { value: "PERFORMANCE", label: "Performance / Slow Response / Timeout" },
  { value: "SECURITY", label: "Security / Access Glitch" },
  { value: "UI_BUG", label: "UI Layout / Display Issue" },
  { value: "DATA_INCONSISTENCY", label: "Data Calculation / Database Issue" },
  { value: "FEEDBACK", label: "Client Feedback / Enhancement Suggestion" },
  { value: "OTHER", label: "Other / Custom Issue Category (Specify)" },
];

const createInitialFormState = () => ({
  reporterName: "",
  reporterEmail: "",
  company: "",
  projectId: "",
  customProjectName: "",
  title: "",
  category: "SOFTWARE_BUG",
  customCategory: "",
  description: "",
  expectedBehavior: "",
  actualBehavior: "",
  stepsToReproduce: "",
  environment: "",
  logs: "",
});

export default function RaiseTicket({ onTrackTicket }) {
  const [projects, setProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [submittedTicket, setSubmittedTicket] = useState(null);

  const [form, setForm] = useState(createInitialFormState);

  const loadProjects = async () => {
    setLoadingProjects(true);
    try {
      const data = await getProjects();
      const list = Array.isArray(data) ? data : [];
      setProjects(list);
      if (list.length === 0) {
        setForm((prev) => ({ ...prev, projectId: "CUSTOM" }));
      }
    } catch (err) {
      setProjects([]);
      setForm((prev) => ({ ...prev, projectId: "CUSTOM" }));
    } finally {
      setLoadingProjects(false);
    }
  };

  useEffect(() => {
    localStorage.removeItem("customer_rep_name");
    localStorage.removeItem("customer_rep_email");
    localStorage.removeItem("customer_rep_company");
    loadProjects();
  }, []);

  const update = (field, val) => setForm((prev) => ({ ...prev, [field]: val }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.projectId && projects.length > 0) {
      setError("Please select or specify the delivered project you are reporting an issue for.");
      return;
    }
    if ((form.projectId === "CUSTOM" || projects.length === 0) && !form.customProjectName.trim()) {
      setError("Please specify the delivered project name (e.g. OrderOps).");
      return;
    }
    if (form.category === "OTHER" && !form.customCategory.trim()) {
      setError("Please specify your custom issue or feedback category.");
      return;
    }
    if (!form.reporterEmail) {
      setError("Please enter your contact email so engineering can send resolution updates.");
      return;
    }

    setError("");
    setSubmitting(true);

    try {
      const isCustom = form.projectId === "CUSTOM" || projects.length === 0;
      const targetProjectId = !isCustom && form.projectId ? Number(form.projectId) : (projects.length > 0 ? projects[0].id : null);
      const deliveredProjectName = isCustom
        ? form.customProjectName.trim()
        : (projects.find((p) => String(p.id) === String(form.projectId))?.name || "");
      const projectPrefix = isCustom ? `[Delivered Project: ${deliveredProjectName}] ` : "";

      const resolvedCategory = form.category === "OTHER"
        ? (form.customCategory.trim() || "OTHER")
        : form.category;

      const fullDescription = [
        projectPrefix,
        form.company ? `[Client: ${form.company}] ` : "",
        form.description
      ].join("").trim();

      const fullTitle = projectPrefix
        ? `${projectPrefix}${form.title}`
        : form.title;

      const payload = {
        title: fullTitle,
        description: fullDescription,
        projectId: targetProjectId,
        projectName: deliveredProjectName,
        category: resolvedCategory,
        expectedBehavior: form.expectedBehavior,
        actualBehavior: form.actualBehavior,
        stepsToReproduce: form.stepsToReproduce,
        environment: form.environment,
        logs: form.logs,
        reporterName: form.reporterName || "Client / QA Reporter",
        reporterEmail: form.reporterEmail,
      };

      const res = await submitCustomerTicket(payload);
      setSubmittedTicket(res);

      // Save to local submission history
      try {
        const stored = JSON.parse(localStorage.getItem("customer_reported_tickets") || "[]");
        const updated = [res, ...stored.filter((t) => t.id !== res.id)];
        localStorage.setItem("customer_reported_tickets", JSON.stringify(updated));
      } catch (e) { }

      // Reset all reporter, project, and issue fields after submission
      setForm({
        ...createInitialFormState(),
        projectId: projects.length > 0 ? "" : "CUSTOM",
      });
    } catch (err) {
      setError(err.message || "Failed to submit ticket.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div className="page-tag">CODEGUARD CLIENT DELIVERY & QA DESK</div>
        <h1 className="page-title">Report an Issue or Feedback on Delivered Projects</h1>
        <p className="page-desc">
          All projects listed below were engineered and delivered by <strong>CodeGuard</strong>. If you discovered a defect, runtime error, or wish to submit feedback, log your ticket below—no login required. Your report routes directly to <strong>CodeGuard HR Triage</strong>, which will assign a developer to resolve it using our autonomous AI multi-agent engine.
        </p>
      </div>



      {submittedTicket && (
        <div className="alert-banner alert-success" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <CheckCircle2 size={24} />
            <div>
              <strong>Ticket Logged Successfully!</strong> Ticket Number:{" "}
              <span style={{ fontFamily: "monospace", fontSize: "16px", fontWeight: 700, color: "#fff" }}>
                {submittedTicket.ticketNumber}
              </span>
              <div style={{ fontSize: "12px", color: "#a7f3d0", marginTop: "2px" }}>
                An engineering incident has been queued. CodeGuard HR Triage will review and assign a developer resolver.
              </div>
            </div>
          </div>

          <button
            className="btn-primary"
            style={{ padding: "8px 16px", fontSize: "13px" }}
            onClick={() => onTrackTicket(submittedTicket.ticketNumber)}
          >
            Track This Ticket Now <ArrowRight size={14} />
          </button>
        </div>
      )}

      {error && (
        <div className="alert-banner alert-error">
          <AlertCircle size={20} />
          <div>{error}</div>
        </div>
      )}

      <form className="ticket-form-card" onSubmit={handleSubmit} autoComplete="off">
        <div style={{ borderBottom: "1px solid var(--border-subtle)", paddingBottom: "16px", marginBottom: "20px" }}>
          <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#fff", display: "flex", alignItems: "center", gap: "8px" }}>
            <Info size={16} color="#38bdf8" /> 1. Contact / Reporter Information
          </h3>
          <p style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "4px" }}>
            Enter your contact details so CodeGuard operations can notify you when the fix or response is ready.
          </p>
        </div>

        <div className="form-grid">
          <div className="form-group">
            <label>
              Your Name / Title <span className="required">*</span>
            </label>
            <input
              required
              placeholder="e.g. Alex Johnson (QA Lead / Product Manager)"
              value={form.reporterName}
              onChange={(e) => update("reporterName", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label>
              Your Email Address <span className="required">*</span>
            </label>
            <input
              required
              type="email"
              placeholder="qa@clientcompany.com"
              value={form.reporterEmail}
              onChange={(e) => update("reporterEmail", e.target.value)}
            />
          </div>

          <div className="form-group full-width">
            <label>Client Organization / Company Name</label>
            <input
              placeholder="e.g. Acme Corporation / Retail Division"
              value={form.company}
              onChange={(e) => update("company", e.target.value)}
            />
          </div>
        </div>

        <div style={{ borderBottom: "1px solid var(--border-subtle)", paddingBottom: "16px", margin: "24px 0 20px" }}>
          <h3 style={{ fontSize: "15px", fontWeight: 700, color: "#fff", display: "flex", alignItems: "center", gap: "8px" }}>
            <FolderGit2 size={16} color="#818cf8" /> 2. Delivered Project & Technical Details
          </h3>
          <p style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "4px" }}>
            Select the software project delivered by CodeGuard or specify a different project/module.
          </p>
        </div>

        <div className="form-grid">
          <div className="form-group">
            <label>
              Delivered Project <span className="required">*</span>
            </label>
            <select
              required
              value={form.projectId}
              onChange={(e) => update("projectId", e.target.value)}
              disabled={loadingProjects}
            >
              {loadingProjects && <option value="">Loading delivered projects…</option>}
              {!loadingProjects && projects.length > 0 && (
                <option value="">Select a delivered project…</option>
              )}
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.technology ? `(${p.technology})` : ""}
                </option>
              ))}
              {projects.length === 0 && (
                <option value="CUSTOM">No existing projects — specify delivered project below</option>
              )}
              <option value="CUSTOM">+ Other / Different Project Delivered by CodeGuard</option>
            </select>
            <span className="form-hint">The software solution delivered by CodeGuard.</span>
          </div>

          <div className="form-group">
            <label>
              Issue / Feedback Category <span className="required">*</span>
            </label>
            <select
              value={form.category}
              onChange={(e) => update("category", e.target.value)}
            >
              {CATEGORIES.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          {form.projectId === "CUSTOM" && (
            <div className="form-group full-width" style={{ marginTop: "4px" }}>
              <label>
                Specify Delivered Project / Module Name <span className="required">*</span>
              </label>
              <input
                required
                placeholder="e.g. CodeGuard Payment Gateway, Inventory ERP, Mobile App"
                value={form.customProjectName}
                onChange={(e) => update("customProjectName", e.target.value)}
              />
              <span className="form-hint">Enter the project or module name delivered by CodeGuard for your team.</span>
            </div>
          )}

          {form.category === "OTHER" && (
            <div className="form-group full-width" style={{ marginTop: "4px" }}>
              <label>
                Specify Custom Issue Category / Feedback Type <span className="required">*</span>
              </label>
              <input
                required
                placeholder="e.g. Third-Party Webhook Failure, Report Export Formatting, Billing Calculation"
                value={form.customCategory}
                onChange={(e) => update("customCategory", e.target.value)}
              />
              <span className="form-hint">Give a unique category name describing this ticket.</span>
            </div>
          )}

          <div className="form-group full-width">
            <label>
              Issue Title / Summary <span className="required">*</span>
            </label>
            <input
              required
              placeholder="e.g. Checkout page returns 500 Internal Server Error when applying discount"
              value={form.title}
              onChange={(e) => update("title", e.target.value)}
            />
          </div>

          <div className="form-group full-width">
            <label>
              Detailed Failure Description or Client Feedback <span className="required">*</span>
            </label>
            <textarea
              required
              rows={4}
              placeholder="Describe what occurred, what feedback you have, or how often the issue happens..."
              value={form.description}
              onChange={(e) => update("description", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label>Expected Behavior</label>
            <textarea
              rows={2}
              placeholder="What did you expect the software to do?"
              value={form.expectedBehavior}
              onChange={(e) => update("expectedBehavior", e.target.value)}
            />
          </div>

          <div className="form-group">
            <label>Actual Behavior</label>
            <textarea
              rows={2}
              placeholder="What happened instead?"
              value={form.actualBehavior}
              onChange={(e) => update("actualBehavior", e.target.value)}
            />
          </div>

          <div className="form-group full-width">
            <label>Steps To Reproduce</label>
            <textarea
              rows={3}
              placeholder="1. Navigate to /checkout&#10;2. Enter promo code 'SAVE20'&#10;3. Click Apply&#10;4. Error appears"
              value={form.stepsToReproduce}
              onChange={(e) => update("stepsToReproduce", e.target.value)}
            />
          </div>

          <div className="form-group full-width">
            <label>Environment / Test Setup</label>
            <input
              placeholder="e.g. Staging Server v1.4, Chrome 124 on macOS, Mobile Safari on iOS 17"
              value={form.environment}
              onChange={(e) => update("environment", e.target.value)}
            />
          </div>

          <div className="form-group full-width">
            <label>Console Logs / Error Stack Trace</label>
            <textarea
              className="monospace"
              rows={4}
              placeholder="Paste any browser console errors, server logs, or API responses here..."
              value={form.logs}
              onChange={(e) => update("logs", e.target.value)}
            />
          </div>
        </div>

        <div className="form-actions">
          <button className="btn-primary" type="submit" disabled={submitting}>
            {submitting ? "Submitting to CodeGuard Triage…" : "Submit Issue to CodeGuard Engineering"}
            <Send size={15} />
          </button>
        </div>
      </form>
    </div>
  );
}
