import React, { useEffect, useState } from "react";
import {
  FolderGit2,
  Upload,
  GitBranch,
  PlayCircle,
  X,
  CheckCircle2,
  AlertCircle,
  FileCode2,
  FolderOpen,
  Plus,
  Trash2,
  RefreshCw,
} from "lucide-react";
import {
  checkProjectPath,
  createIncidentFromTicket,
  getProject,
  investigateIncident,
  saveProjectFiles,
  updateProject,
  uploadProjectWorkspace,
} from "../api/codeGuardApi";

export default function LaunchInvestigationModal({ ticket, onClose, onLaunched }) {
  const [sourceType, setSourceType] = useState("local"); // "local" | "upload" | "paste" | "github"
  const [repoPath, setRepoPath] = useState("");
  const [pathCheck, setPathCheck] = useState(null);
  const [checkingPath, setCheckingPath] = useState(false);

  const [selectedFiles, setSelectedFiles] = useState([]); // File[] from ZIP or Folder picker
  const [uploadModeLabel, setUploadModeLabel] = useState("");

  const [pastedFiles, setPastedFiles] = useState([
    { path: "src/main.py", content: "" },
  ]);

  const [gitUrl, setGitUrl] = useState("");
  const [gitBranch, setGitBranch] = useState("main");

  const [loadingProject, setLoadingProject] = useState(true);
  const [launching, setLaunching] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadExistingProject() {
      if (!ticket?.projectId) {
        setLoadingProject(false);
        return;
      }
      try {
        const proj = await getProject(ticket.projectId);
        if (!active || !proj) return;

        const existingPath = proj.repositoryPath || "";
        const existingUrl = proj.gitRepositoryUrl || "";
        const isRemote = existingUrl.startsWith("http://") || existingUrl.startsWith("https://") || existingUrl.startsWith("git@");

        setRepoPath(existingPath);
        setGitUrl(isRemote ? existingUrl : "");
        setGitBranch(proj.gitBaseBranch || "main");

        if (isRemote && !existingPath) {
          setSourceType("github");
        } else if (existingPath) {
          setSourceType("local");
          verifyPath(existingPath);
        } else {
          setSourceType("local");
        }
      } catch (err) {
        console.warn("Could not load linked project:", err);
      } finally {
        if (active) setLoadingProject(false);
      }
    }
    loadExistingProject();
    return () => { active = false; };
  }, [ticket?.projectId]);

  async function verifyPath(targetPath) {
    const clean = (targetPath || "").trim();
    if (!clean) {
      setPathCheck(null);
      return null;
    }
    setCheckingPath(true);
    try {
      const info = await checkProjectPath(clean);
      setPathCheck(info);
      return info;
    } catch (err) {
      setPathCheck({ exists: false, fileCount: 0, sampleFiles: [] });
      return null;
    } finally {
      setCheckingPath(false);
    }
  }

  useEffect(() => {
    if (sourceType !== "local") return;
    const handle = setTimeout(() => {
      if (repoPath.trim()) {
        verifyPath(repoPath);
      } else {
        setPathCheck(null);
      }
    }, 350);
    return () => clearTimeout(handle);
  }, [repoPath, sourceType]);

  if (!ticket) return null;

  const projectName = ticket.projectName || "Delivered Project";

  function addPastedFile() {
    setPastedFiles((prev) => [...prev, { path: "", content: "" }]);
  }

  function updatePastedFile(index, field, value) {
    setPastedFiles((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  }

  function removePastedFile(index) {
    setPastedFiles((prev) => prev.filter((_, idx) => idx !== index));
  }

  const handleLaunch = async (e) => {
    e.preventDefault();
    setError("");
    setStatusMessage("");

    try {
      setLaunching(true);

      if (sourceType === "local") {
        if (!repoPath.trim()) {
          throw new Error("Please enter a local project folder path, or switch to 'Upload Folder / ZIP' or 'Paste Code Files'.");
        }
        setStatusMessage("Verifying project directory on disk...");
        const info = await verifyPath(repoPath);
        if (!info || !info.exists || !info.isDirectory) {
          throw new Error(`Directory not found on disk: "${repoPath}". Enter an existing folder, upload a folder/ZIP, or paste code files.`);
        }
        if (!info.fileCount || info.fileCount === 0) {
          throw new Error(`Folder "${repoPath}" is empty (0 files found). Add code files or use Upload / Paste Code.`);
        }

        setStatusMessage("Connecting local project folder...");
        await updateProject(ticket.projectId, {
          name: projectName,
          repositoryPath: info.normalizedPath || repoPath.trim(),
          gitRepositoryUrl: `file://${info.normalizedPath || repoPath.trim()}`,
          gitProvider: "LOCAL",
          gitBaseBranch: gitBranch.trim() || "main",
          technology: "Auto-Detected",
          teamId: ticket.teamId || 1,
        });
      } else if (sourceType === "upload") {
        if (!selectedFiles.length) {
          throw new Error("Please select a project folder or .zip archive to upload first.");
        }
        setStatusMessage(`Uploading ${selectedFiles.length} item(s) to CodeGuard workspace...`);
        await uploadProjectWorkspace(ticket.projectId, selectedFiles, repoPath.trim() || null);
      } else if (sourceType === "paste") {
        const validFiles = pastedFiles.filter((f) => f.path.trim() && f.content.trim());
        if (!validFiles.length) {
          throw new Error("Please provide at least one file path (e.g. src/order_service.py) and paste its code.");
        }
        setStatusMessage(`Saving ${validFiles.length} pasted code file(s) to workspace...`);
        await saveProjectFiles(ticket.projectId, validFiles, repoPath.trim() || null);
      } else if (sourceType === "github") {
        if (!gitUrl.trim()) {
          throw new Error("Please enter a valid GitHub repository URL.");
        }
        setStatusMessage("Linking remote GitHub repository...");
        await updateProject(ticket.projectId, {
          name: projectName,
          repositoryPath: null,
          gitRepositoryUrl: gitUrl.trim(),
          gitProvider: "GITHUB",
          gitBaseBranch: gitBranch.trim() || "main",
          technology: "Auto-Detected",
          teamId: ticket.teamId || 1,
        });
      }

      setStatusMessage("Creating incident & starting autonomous AI agents...");
      const res = await createIncidentFromTicket(ticket.id);
      const incId = res.incidentId;

      if (!incId) {
        throw new Error("Incident could not be generated from ticket.");
      }

      try {
        await investigateIncident(incId);
      } catch (investigateErr) {
        console.warn("Async investigation trigger response:", investigateErr);
      }

      if (onLaunched) {
        onLaunched({ id: incId, title: ticket.title, projectId: ticket.projectId });
      }
      onClose();
    } catch (err) {
      setError(err.message || "Failed to start AI investigation.");
      setLaunching(false);
      setStatusMessage("");
    }
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 1100 }}>
      <div
        className="modal-card"
        style={{
          width: "min(720px, 95vw)",
          maxHeight: "90vh",
          overflowY: "auto",
          background: "#0c101c",
          border: "1px solid rgba(56, 189, 248, 0.35)",
          boxShadow: "0 25px 60px rgba(0, 0, 0, 0.7), 0 0 40px rgba(56, 189, 248, 0.15)",
          borderRadius: "16px",
          padding: "24px 28px",
          color: "#fff",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "16px" }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "4px" }}>
              <span className="ticket-num-badge">{ticket.ticketNumber}</span>
              <span style={{ fontSize: "11px", fontWeight: 700, padding: "2px 8px", borderRadius: "10px", background: "rgba(56, 189, 248, 0.15)", color: "#38bdf8" }}>
                {projectName}
              </span>
            </div>
            <h2 style={{ fontSize: "18px", fontWeight: 800, margin: "4px 0" }}>
              Provide Project Codebase & Launch AI Investigation
            </h2>
            <p style={{ fontSize: "12px", color: "#94a3b8", margin: 0 }}>
              CodeGuard AI agents need real source files to diagnose the issue. Choose a local folder, upload a folder/ZIP, paste files directly, or connect GitHub.
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={launching}
            style={{ background: "transparent", border: "none", color: "#64748b", cursor: "pointer", padding: "4px" }}
          >
            <X size={20} />
          </button>
        </div>

        {error && (
          <div style={{ background: "rgba(239, 68, 68, 0.12)", border: "1px solid rgba(239, 68, 68, 0.3)", borderRadius: "8px", padding: "10px 14px", color: "#fca5a5", fontSize: "12px", display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px" }}>
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <div>{error}</div>
          </div>
        )}

        <form onSubmit={handleLaunch} style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          {/* 4-Tab Code Source Selector */}
          <div>
            <label style={{ fontSize: "12px", fontWeight: 700, color: "#cbd5e1", display: "block", marginBottom: "8px" }}>
              How do you want to supply the project code?
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "8px" }}>
              {[
                { key: "local", icon: FolderGit2, label: "Local Folder" },
                { key: "upload", icon: Upload, label: "Upload Folder / ZIP" },
                { key: "paste", icon: FileCode2, label: "Paste Code Files" },
                { key: "github", icon: GitBranch, label: "GitHub Remote" },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = sourceType === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => { setSourceType(tab.key); setError(""); }}
                    style={{
                      background: active ? "rgba(56, 189, 248, 0.16)" : "#131b2e",
                      border: active ? "1px solid #38bdf8" : "1px solid #24304f",
                      borderRadius: "8px",
                      padding: "10px 8px",
                      color: active ? "#38bdf8" : "#94a3b8",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    <Icon size={17} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* TAB 1: LOCAL FOLDER PATH */}
          {sourceType === "local" && (
            <div style={{ background: "#111827", border: "1px solid #1f293d", borderRadius: "10px", padding: "14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                <label style={{ fontSize: "11px", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>
                  Local Project Directory / Disk Path *
                </label>
                {loadingProject && <span style={{ fontSize: "11px", color: "#38bdf8" }}>Checking saved path…</span>}
              </div>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  style={{
                    flex: 1,
                    padding: "10px 12px",
                    background: "#080c14",
                    border: "1px solid #2c3854",
                    borderRadius: "8px",
                    color: "#fff",
                    fontSize: "13px",
                    fontFamily: "monospace",
                    outline: "none",
                  }}
                  value={repoPath}
                  onChange={(e) => setRepoPath(e.target.value)}
                  placeholder="e.g. D:/MyProjects/orderops or D:/AICodeGuard/test-repo"
                />
                <button
                  type="button"
                  onClick={() => verifyPath(repoPath)}
                  disabled={checkingPath || !repoPath.trim()}
                  style={{
                    background: "#1e293b",
                    border: "1px solid #334155",
                    borderRadius: "8px",
                    padding: "0 12px",
                    color: "#cbd5e1",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                  }}
                >
                  <RefreshCw size={13} className={checkingPath ? "spin" : ""} /> Check
                </button>
              </div>

              {!repoPath.trim() ? (
                <div style={{ marginTop: "10px", fontSize: "11px", color: "#f59e0b", display: "flex", alignItems: "center", gap: "6px" }}>
                  <AlertCircle size={14} />
                  <span>No folder linked to "{projectName}" yet. Enter a folder path above, or switch to <strong>Upload Folder / ZIP</strong> or <strong>Paste Code Files</strong>.</span>
                </div>
              ) : pathCheck?.exists && pathCheck.fileCount > 0 ? (
                <div style={{ marginTop: "10px", background: "rgba(16, 185, 129, 0.08)", border: "1px solid rgba(16, 185, 129, 0.25)", borderRadius: "8px", padding: "10px 12px" }}>
                  <div style={{ fontSize: "12px", color: "#34d399", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
                    <CheckCircle2 size={14} />
                    <span>Verified: {pathCheck.fileCount} source file(s) found {pathCheck.hasGit ? "(Git repo ready)" : "(Git will auto-init)"}</span>
                  </div>
                  {pathCheck.sampleFiles?.length > 0 && (
                    <div style={{ marginTop: "6px", display: "flex", flexWrap: "wrap", gap: "5px" }}>
                      {pathCheck.sampleFiles.slice(0, 8).map((f) => (
                        <span key={f} style={{ fontSize: "10px", fontFamily: "monospace", background: "#080c14", color: "#cbd5e1", padding: "2px 6px", borderRadius: "4px", border: "1px solid #1e293b" }}>
                          {f}
                        </span>
                      ))}
                      {pathCheck.fileCount > 8 && (
                        <span style={{ fontSize: "10px", color: "#94a3b8", padding: "2px 4px" }}>
                          +{pathCheck.fileCount - 8} more
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ) : pathCheck && (!pathCheck.exists || pathCheck.fileCount === 0) ? (
                <div style={{ marginTop: "10px", fontSize: "11px", color: "#f87171", display: "flex", alignItems: "center", gap: "6px" }}>
                  <AlertCircle size={14} />
                  <span>
                    {!pathCheck.exists
                      ? `Folder not found on disk: ${repoPath}`
                      : `Folder exists but contains 0 source files. Upload a ZIP/Folder or paste code files instead.`}
                  </span>
                </div>
              ) : null}
            </div>
          )}

          {/* TAB 2: UPLOAD FOLDER OR ZIP */}
          {sourceType === "upload" && (
            <div style={{ background: "#111827", border: "1px dashed #38bdf8", borderRadius: "10px", padding: "18px", textAlign: "center" }}>
              <Upload size={26} color="#38bdf8" style={{ margin: "0 auto 8px" }} />
              <p style={{ fontSize: "13px", fontWeight: 700, color: "#fff", margin: "0 0 4px" }}>
                {uploadModeLabel || "Upload a Project Folder or .ZIP Archive"}
              </p>
              <p style={{ fontSize: "11px", color: "#94a3b8", margin: "0 0 14px" }}>
                CodeGuard will extract and save all source files into a dedicated workspace directory before running AI agents.
              </p>

              <input
                type="file"
                accept=".zip"
                id="modal-zip-upload"
                style={{ display: "none" }}
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length) {
                    setSelectedFiles(files);
                    setUploadModeLabel(`ZIP Selected: ${files[0].name}`);
                  }
                }}
              />
              <input
                type="file"
                id="modal-folder-upload"
                webkitdirectory=""
                directory=""
                multiple
                style={{ display: "none" }}
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length) {
                    setSelectedFiles(files);
                    setUploadModeLabel(`Folder Selected: ${files.length} file(s) ready to upload`);
                  }
                }}
              />

              <div style={{ display: "flex", justifyContent: "center", gap: "10px", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn-purple"
                  style={{ padding: "8px 14px", fontSize: "12px", display: "inline-flex", alignItems: "center", gap: "6px" }}
                  onClick={() => document.getElementById("modal-folder-upload")?.click()}
                >
                  <FolderOpen size={14} /> Choose Folder from PC
                </button>
                <button
                  type="button"
                  style={{ background: "#1e293b", border: "1px solid #38bdf8", borderRadius: "8px", padding: "8px 14px", color: "#38bdf8", fontSize: "12px", fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "6px" }}
                  onClick={() => document.getElementById("modal-zip-upload")?.click()}
                >
                  <Upload size={14} /> Upload .ZIP Archive
                </button>
              </div>

              {selectedFiles.length > 0 && (
                <div style={{ marginTop: "12px", textAlign: "left", background: "#080c14", border: "1px solid #1e293b", borderRadius: "8px", padding: "10px 12px", maxHeight: "110px", overflowY: "auto" }}>
                  <div style={{ fontSize: "11px", color: "#34d399", fontWeight: 700, marginBottom: "4px" }}>
                    Ready to upload ({selectedFiles.length} item{selectedFiles.length === 1 ? "" : "s"}):
                  </div>
                  <div style={{ fontSize: "11px", fontFamily: "monospace", color: "#cbd5e1" }}>
                    {selectedFiles.slice(0, 10).map((f, idx) => (
                      <div key={idx}>{f.webkitRelativePath || f.name}</div>
                    ))}
                    {selectedFiles.length > 10 && <div style={{ color: "#94a3b8" }}>…and {selectedFiles.length - 10} more</div>}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PASTE CODE FILES DIRECTLY */}
          {sourceType === "paste" && (
            <div style={{ background: "#111827", border: "1px solid #1f293d", borderRadius: "10px", padding: "14px", display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#fff" }}>Paste Code Files Directly</div>
                  <div style={{ fontSize: "11px", color: "#94a3b8" }}>Enter the relative file path (e.g. <code style={{ color: "#38bdf8" }}>src/order_service.py</code>) and paste your code below.</div>
                </div>
                <button
                  type="button"
                  onClick={addPastedFile}
                  style={{ background: "rgba(56, 189, 248, 0.15)", border: "1px solid rgba(56, 189, 248, 0.4)", borderRadius: "6px", padding: "6px 10px", color: "#38bdf8", fontSize: "11px", fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "4px" }}
                >
                  <Plus size={13} /> Add File
                </button>
              </div>

              {pastedFiles.map((item, idx) => (
                <div key={idx} style={{ background: "#080c14", border: "1px solid #24304f", borderRadius: "8px", padding: "10px", display: "flex", flexDirection: "column", gap: "8px" }}>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    <FileCode2 size={15} color="#38bdf8" />
                    <input
                      style={{ flex: 1, padding: "7px 10px", background: "#111827", border: "1px solid #2c3854", borderRadius: "6px", color: "#fff", fontSize: "12px", fontFamily: "monospace" }}
                      placeholder="File path (e.g. src/order_service.py or app.js)"
                      value={item.path}
                      onChange={(e) => updatePastedFile(idx, "path", e.target.value)}
                    />
                    {pastedFiles.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removePastedFile(idx)}
                        style={{ background: "rgba(239, 68, 68, 0.15)", border: "none", borderRadius: "6px", padding: "7px", color: "#f87171", cursor: "pointer" }}
                        title="Remove file"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={6}
                    style={{ width: "100%", padding: "8px 10px", background: "#05080f", border: "1px solid #1e293b", borderRadius: "6px", color: "#e2e8f0", fontSize: "12px", fontFamily: "monospace", resize: "vertical" }}
                    placeholder="// Paste your source code here..."
                    value={item.content}
                    onChange={(e) => updatePastedFile(idx, "content", e.target.value)}
                  />
                </div>
              ))}
            </div>
          )}

          {/* TAB 4: GITHUB REMOTE */}
          {sourceType === "github" && (
            <div style={{ background: "#111827", border: "1px solid #1f293d", borderRadius: "10px", padding: "14px", display: "flex", flexDirection: "column", gap: "10px" }}>
              <div>
                <label style={{ fontSize: "11px", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", display: "block", marginBottom: "4px" }}>
                  GitHub Repository URL *
                </label>
                <input
                  style={{ width: "100%", padding: "9px 12px", background: "#080c14", border: "1px solid #2c3854", borderRadius: "8px", color: "#fff", fontSize: "13px" }}
                  placeholder="https://github.com/organization/repo.git"
                  value={gitUrl}
                  onChange={(e) => setGitUrl(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: "11px", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", display: "block", marginBottom: "4px" }}>
                  Base Branch
                </label>
                <input
                  style={{ width: "100%", padding: "9px 12px", background: "#080c14", border: "1px solid #2c3854", borderRadius: "8px", color: "#fff", fontSize: "13px" }}
                  placeholder="main"
                  value={gitBranch}
                  onChange={(e) => setGitBranch(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* Autonomous Agents Pipeline Summary */}
          <div style={{ background: "#080c14", border: "1px solid #1e293b", borderRadius: "10px", padding: "12px 14px" }}>
            <div style={{ fontSize: "11px", fontWeight: 700, color: "#64748b", textTransform: "uppercase", marginBottom: "6px" }}>
              Autonomous Multi-Agent Pipeline
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "11px", color: "#94a3b8", flexWrap: "wrap", gap: "6px" }}>
              <span>1. Code Scanner</span>
              <span>→</span>
              <span>2. Root Cause Diagnostician</span>
              <span>→</span>
              <span>3. Fix Generator</span>
              <span>→</span>
              <span>4. Test Validator</span>
            </div>
          </div>

          {statusMessage && (
            <div style={{ fontSize: "12px", color: "#38bdf8", fontWeight: 600, textAlign: "right" }}>
              {statusMessage}
            </div>
          )}

          {/* Action buttons */}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "4px" }}>
            <button
              type="button"
              onClick={onClose}
              disabled={launching}
              style={{ background: "#1f293d", border: "none", borderRadius: "8px", padding: "10px 18px", color: "#cbd5e1", fontSize: "13px", fontWeight: 600, cursor: "pointer" }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={launching}
              style={{
                background: "linear-gradient(135deg, #0284c7, #2563eb)",
                border: "none",
                borderRadius: "8px",
                padding: "10px 20px",
                color: "#fff",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                boxShadow: "0 4px 14px rgba(37, 99, 235, 0.4)",
              }}
            >
              <PlayCircle size={16} />
              {launching ? "Starting AI Agents…" : "Launch AI Investigation"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
