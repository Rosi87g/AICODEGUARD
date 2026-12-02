import React, { useState } from "react";
import {
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FolderGit2,
  Loader2,
  Search,
  Sparkles,
  Target,
  TestTube2,
  Wrench,
  AlertCircle,
} from "lucide-react";

const STEP_META = {
  context: { icon: FolderGit2, color: "#38bdf8", badge: "WORKSPACE" },
  thinking: { icon: Brain, color: "#c084fc", badge: "THINKING" },
  search: { icon: Search, color: "#f59e0b", badge: "SEARCH" },
  read: { icon: FileCode2, color: "#60a5fa", badge: "READ FILE" },
  root_cause: { icon: Target, color: "#f472b6", badge: "DIAGNOSIS" },
  fix: { icon: Wrench, color: "#34d399", badge: "EDIT CODE" },
  test: { icon: TestTube2, color: "#818cf8", badge: "TEST GEN" },
  complete: { icon: CheckCircle2, color: "#10b981", badge: "READY" },
  error: { icon: AlertCircle, color: "#f87171", badge: "ERROR" },
};

export default function AgentLiveWorkflow({ steps = [], running = false }) {
  const [expanded, setExpanded] = useState(false);

  if (!steps.length && !running) return null;

  const latestStep = steps.length > 0 ? steps[steps.length - 1] : null;
  const latestMeta = latestStep ? (STEP_META[latestStep.step_type] || STEP_META.thinking) : STEP_META.thinking;
  const LatestIcon = latestMeta.icon;

  return (
    <div
      style={{
        background: "rgba(13, 19, 32, 0.85)",
        border: running ? "1px solid rgba(56, 189, 248, 0.4)" : "1px solid rgba(148, 163, 184, 0.2)",
        borderRadius: "10px",
        marginBottom: "14px",
        overflow: "hidden",
      }}
    >
      {/* Compact Clickable Header Bar (Antigravity-style Thinking Accordion) */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        style={{
          width: "100%",
          background: "transparent",
          border: "none",
          padding: "10px 14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          cursor: "pointer",
          textAlign: "left",
          color: "#e2e8f0",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0, flex: 1 }}>
          {expanded ? <ChevronDown size={15} color="#94a3b8" /> : <ChevronRight size={15} color="#94a3b8" />}
          {running ? (
            <Loader2 size={14} className="spin" color="#38bdf8" />
          ) : (
            <Sparkles size={14} color="#a78bfa" />
          )}
          <span style={{ fontSize: "12px", fontWeight: 700, color: "#f8fafc", whiteSpace: "nowrap" }}>
            {running ? "Agent thinking & inspecting codebase" : "Thought & Workflow Process"}
          </span>
          <span
            style={{
              fontSize: "10px",
              fontWeight: 700,
              color: running ? "#38bdf8" : "#94a3b8",
              background: running ? "rgba(56, 189, 248, 0.14)" : "rgba(148, 163, 184, 0.12)",
              padding: "1px 7px",
              borderRadius: "999px",
              whiteSpace: "nowrap",
            }}
          >
            {steps.length} step{steps.length === 1 ? "" : "s"}
          </span>

          {/* Single-line preview of current/latest action without taking vertical height */}
          {!expanded && latestStep && (
            <span
              style={{
                fontSize: "12px",
                color: "#94a3b8",
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                minWidth: 0,
              }}
            >
              <span style={{ color: "#475569" }}>·</span>
              <LatestIcon size={12} color={latestMeta.color} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {latestStep.title}
              </span>
              {latestStep.file && (
                <code style={{ fontSize: "11px", color: "#38bdf8", background: "#020617", padding: "1px 5px", borderRadius: "4px" }}>
                  {latestStep.file}
                </code>
              )}
            </span>
          )}
        </div>

        <span style={{ fontSize: "11px", color: "#38bdf8", fontWeight: 600, whiteSpace: "nowrap" }}>
          {expanded ? "Hide steps" : "Show steps"}
        </span>
      </button>

      {/* Expandable Compact Step Timeline */}
      {expanded && (
        <div
          style={{
            borderTop: "1px solid rgba(30, 41, 59, 0.9)",
            padding: "8px 14px 10px",
            maxHeight: "240px",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: "4px",
            background: "rgba(6, 10, 18, 0.7)",
          }}
        >
          {steps.length === 0 ? (
            <div style={{ fontSize: "12px", color: "#94a3b8", padding: "4px 0" }}>
              Initializing AI agent tools and scanning repository…
            </div>
          ) : (
            steps.map((step, idx) => {
              const meta = STEP_META[step.step_type] || STEP_META.thinking;
              const Icon = meta.icon;
              const isRunning = step.status === "running" || (running && idx === steps.length - 1 && step.step_type !== "complete");

              return (
                <div
                  key={step.id || idx}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "4px 6px",
                    borderRadius: "6px",
                    background: isRunning ? "rgba(56, 189, 248, 0.08)" : "transparent",
                    fontSize: "12px",
                  }}
                >
                  {isRunning ? (
                    <Loader2 size={13} className="spin" color="#38bdf8" style={{ flexShrink: 0 }} />
                  ) : (
                    <Icon size={13} color={meta.color} style={{ flexShrink: 0 }} />
                  )}

                  <span
                    style={{
                      fontSize: "9px",
                      fontWeight: 800,
                      color: meta.color,
                      minWidth: "66px",
                      letterSpacing: "0.04em",
                    }}
                  >
                    {meta.badge}
                  </span>

                  <span style={{ color: "#e2e8f0", fontWeight: 500, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={step.detail ? `${step.title} — ${step.detail}` : step.title}>
                    {step.title}
                    {step.detail && (
                      <span style={{ color: "#64748b", marginLeft: "6px", fontWeight: 400 }}>
                        — {step.detail}
                      </span>
                    )}
                  </span>

                  {step.file && (
                    <code style={{ fontSize: "10px", color: "#38bdf8", background: "#020617", padding: "1px 6px", borderRadius: "4px", flexShrink: 0 }}>
                      {step.file}
                    </code>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
