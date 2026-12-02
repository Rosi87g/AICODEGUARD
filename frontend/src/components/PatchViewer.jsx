import { Check, CheckCircle2, Code2, Download, FileCode2, FolderOpen, GitBranch, GitPullRequest, ShieldAlert, TestTube2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { getProjectFile } from "../api/codeGuardApi";

function splitLines(value) {
    if (value === undefined || value === null || value === "") return [];
    return String(value).replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
}

function normalizeText(value) {
    return String(value || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function buildSideBySideDiff(oldCode, newCode) {
    const oldLines = splitLines(oldCode);
    const newLines = splitLines(newCode);
    const rows = [];
    const dp = Array.from({ length: oldLines.length + 1 }, () =>
        new Array(newLines.length + 1).fill(0)
    );

    for (let i = oldLines.length - 1; i >= 0; i -= 1) {
        for (let j = newLines.length - 1; j >= 0; j -= 1) {
            dp[i][j] = oldLines[i] === newLines[j]
                ? dp[i + 1][j + 1] + 1
                : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }

    let i = 0;
    let j = 0;
    while (i < oldLines.length || j < newLines.length) {
        if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
            rows.push({ type: "context", old: oldLines[i], new: newLines[j], oldLine: i + 1, newLine: j + 1 });
            i += 1;
            j += 1;
            continue;
        }

        const canAdd = j < newLines.length;
        const canRemove = i < oldLines.length;

        if (canRemove && (!canAdd || dp[i + 1][j] >= dp[i][j + 1])) {
            rows.push({ type: "removed", old: oldLines[i], new: null, oldLine: i + 1, newLine: null });
            i += 1;
        } else if (canAdd) {
            rows.push({ type: "added", old: null, new: newLines[j], oldLine: null, newLine: j + 1 });
            j += 1;
        }
    }

    return rows;
}

function DiffCell({ line, lineNumber, type, side }) {
    const symbol = type === "removed" && side === "old"
        ? "−"
        : type === "added" && side === "new"
            ? "+"
            : " ";

    return (
        <div className={`real-diff-line ${type} ${line === null ? "empty" : ""}`}>
            <span className="diff-line-number">{lineNumber ?? ""}</span>
            <span className="diff-sign">{symbol}</span>
            <code>{line ?? ""}</code>
        </div>
    );
}

function PatchViewer({ fix, repositoryPath, projectId, incidentStatus, onReject, rejecting = false }) {
    const patches = useMemo(() => {
        if (!fix) return [];
        if (Array.isArray(fix.patches) && fix.patches.length) return fix.patches;
        return fix.patch ? [fix.patch] : [];
    }, [fix]);

    const [selectedIndex, setSelectedIndex] = useState(0);
    const [copiedCmd, setCopiedCmd] = useState(false);
    const [fullFileSource, setFullFileSource] = useState(null);
    const [viewMode, setViewMode] = useState("full"); // "full" | "hunk"

    const selectedPatch = patches[Math.min(selectedIndex, Math.max(0, patches.length - 1))];
    const filePath = selectedPatch?.file || "Unknown source file";

    useEffect(() => {
        let active = true;
        setFullFileSource(null);
        if (!projectId || !filePath || filePath === "Unknown source file") return;

        getProjectFile(projectId, filePath)
            .then((res) => {
                if (active && res && typeof res.content === "string") {
                    setFullFileSource(res.content);
                }
            })
            .catch(() => {
                if (active) setFullFileSource(null);
            });

        return () => { active = false; };
    }, [projectId, filePath, incidentStatus]);

    if (!patches.length) return null;

    const snippetOld = selectedPatch.old || "";
    const snippetNew = selectedPatch.new || "";
    const isCreate = String(selectedPatch.operation || "REPLACE").toUpperCase() === "CREATE";

    // Reconstruct full BEFORE and AFTER file code whenever the full file is available
    let fullBefore = snippetOld;
    let fullAfter = snippetNew;
    let hasFullContext = false;

    if (isCreate) {
        fullBefore = "";
        fullAfter = fullFileSource ?? snippetNew;
        hasFullContext = true;
    } else if (typeof fullFileSource === "string" && fullFileSource.length > 0) {
        const normFull = normalizeText(fullFileSource);
        const normOld = normalizeText(snippetOld);
        const normNew = normalizeText(snippetNew);

        if (normOld && normFull.includes(normOld)) {
            fullBefore = normFull;
            fullAfter = normFull.replace(normOld, normNew);
            hasFullContext = true;
        } else if (normNew && normFull.includes(normNew)) {
            fullAfter = normFull;
            fullBefore = normFull.replace(normNew, normOld);
            hasFullContext = true;
        }
    }

    const showingFull = viewMode === "full" && hasFullContext;
    const displayOld = showingFull ? fullBefore : snippetOld;
    const displayNew = showingFull ? fullAfter : snippetNew;

    const diffRows = buildSideBySideDiff(displayOld, displayNew);
    const removedCount = diffRows.filter((row) => row.type === "removed").length;
    const addedCount = diffRows.filter((row) => row.type === "added").length;
    const isResolved = incidentStatus === "RESOLVED" || incidentStatus === "PR_OPENED";

    const testPatch = fix.regression_test || patches.find((patch) => {
        const path = String(patch.file || "").replace(/\\/g, "/").toLowerCase();
        return path.includes("/test/") || path.includes("/tests/") || path.includes(".test.") || path.includes(".spec.");
    });

    function handleDownloadPatch() {
        let patchText = `# AI CodeGuard Unified Git Patch\n# Target File: ${filePath}\n\n`;
        patches.forEach((p) => {
            const file = p.file || filePath;
            const oldLines = splitLines(p.old);
            const newLines = splitLines(p.new);
            patchText += `--- a/${file}\n+++ b/${file}\n`;
            patchText += `@@ -1,${oldLines.length || 1} +1,${newLines.length || 1} @@\n`;
            const rows = buildSideBySideDiff(p.old, p.new);
            rows.forEach((r) => {
                if (r.type === "removed") patchText += `-${r.old}\n`;
                else if (r.type === "added") patchText += `+${r.new}\n`;
                else patchText += ` ${r.old}\n`;
            });
            patchText += `\n`;
        });
        const blob = new Blob([patchText], { type: "text/x-diff;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const sanitized = filePath.split("/").pop() || "fix";
        a.href = url;
        a.download = `codeguard-${sanitized}.patch`;
        a.click();
        URL.revokeObjectURL(url);
    }

    function handleCopyGitCli() {
        const branchName = `fix/codeguard-${filePath.split("/").pop()?.replace(/[^a-z0-9]/gi, "-").toLowerCase() || "issue"}`;
        const cmd = `git checkout -b ${branchName} && git apply codeguard.patch && git commit -am "fix(codeguard): autonomous patch verification passed" && git push origin ${branchName}`;
        navigator.clipboard.writeText(cmd);
        setCopiedCmd(true);
        setTimeout(() => setCopiedCmd(false), 2000);
    }

    return (
        <section className="analysis-card patch-card">
            <div className="section-card-header">
                <div className="section-title-group">
                    <div className="section-icon patch-icon"><GitPullRequest size={18} /></div>
                    <div>
                        <h3>{isResolved ? "Applied Source Code Change" : "Proposed Multi-File Change"}</h3>
                        <p>{isResolved ? "Full previous source vs. applied updated source with exact line highlights" : "Review the full source file and highlighted diff before repository mutation"}</p>
                    </div>
                </div>
                <span className="patch-status">
                    <span /> {patches.length} FILE{patches.length === 1 ? "" : "S"} {isResolved ? "APPLIED" : "READY"}
                </span>
            </div>

            <div className="repo-strip" style={{ flexWrap: "wrap", gap: "8px", background: "rgba(15, 23, 42, 0.7)", border: "1px solid rgba(56, 189, 248, 0.25)", borderRadius: "10px", padding: "10px 14px", marginTop: "10px" }}>
                <div className="repo-file" style={{ color: "#38bdf8", fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
                    <FileCode2 size={16} />
                    <span>Target File: <strong>{filePath}</strong></span>
                </div>
                <div className="repo-path" style={{ color: "#94a3b8", fontSize: "11px", display: "flex", alignItems: "center", gap: "6px" }}>
                    <FolderOpen size={14} />
                    <span>Full Disk Location: <strong style={{ color: "#f1f5f9" }}>{repositoryPath ? `${repositoryPath.replace(/\\/g, '/').replace(/\/+$/, '')}/${filePath.replace(/\\/g, '/').replace(/^\/+/, '')}` : filePath}</strong></span>
                </div>
            </div>

            <div className="patch-file-tabs">
                {patches.map((patch, index) => {
                    const path = String(patch.file || "").replace(/\\/g, "/");
                    const isTest = path.toLowerCase().includes("/test/") || path.toLowerCase().includes("/tests/") || path.toLowerCase().includes(".test.") || path.toLowerCase().includes(".spec.");
                    return (
                        <button
                            key={`${path}-${index}`}
                            className={`patch-file-tab ${selectedIndex === index ? "active" : ""}`}
                            onClick={() => setSelectedIndex(index)}
                        >
                            {isTest ? <TestTube2 size={14} /> : <FileCode2 size={14} />}
                            <span>{path || `Patch ${index + 1}`}</span>
                        </button>
                    );
                })}
            </div>

            <div className="diff-toolbar">
                <div className="diff-counts">
                    <span className="diff-pill removed">− {removedCount} removed</span>
                    <span className="diff-pill added">+ {addedCount} added</span>
                    {hasFullContext && (
                        <div style={{ display: "inline-flex", background: "rgba(15, 23, 42, 0.8)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "8px", padding: "2px", marginLeft: "6px" }}>
                            <button
                                type="button"
                                onClick={() => setViewMode("full")}
                                style={{
                                    border: "none",
                                    borderRadius: "6px",
                                    padding: "4px 10px",
                                    fontSize: "11px",
                                    fontWeight: 600,
                                    background: viewMode === "full" ? "var(--accent, #38bdf8)" : "transparent",
                                    color: viewMode === "full" ? "#04111d" : "#94a3b8",
                                }}
                            >
                                <Code2 size={11} style={{ verticalAlign: "-1px", marginRight: "4px" }} />
                                Full File ({diffRows.length} lines)
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode("hunk")}
                                style={{
                                    border: "none",
                                    borderRadius: "6px",
                                    padding: "4px 10px",
                                    fontSize: "11px",
                                    fontWeight: 600,
                                    background: viewMode === "hunk" ? "var(--accent, #38bdf8)" : "transparent",
                                    color: viewMode === "hunk" ? "#04111d" : "#94a3b8",
                                }}
                            >
                                Changed Lines Only
                            </button>
                        </div>
                    )}
                </div>
                <div className="diff-actions-cluster">
                    <button className="diff-export-btn" onClick={handleDownloadPatch} title="Download standard unified git patch file">
                        <Download size={13} /> Export .patch
                    </button>
                    <button className="diff-export-btn" onClick={handleCopyGitCli} title="Copy git branch and commit commands">
                        {copiedCmd ? <Check size={13} /> : <GitBranch size={13} />}
                        {copiedCmd ? "Copied Git CLI" : "Copy Git Branch Cmd"}
                    </button>
                    <span className="mono-muted">{showingFull ? "FULL FILE · CHANGED LINES HIGHLIGHTED" : "PATCH DIFF · SIDE BY SIDE"}</span>
                </div>
            </div>

            <div className="real-diff" style={{ maxHeight: "520px", overflowY: "auto" }}>
                <div className="real-diff-pane">
                    <div className="pane-label">PREVIOUS CODE · BEFORE PATCH</div>
                    {diffRows.map((row, index) => (
                        <DiffCell key={`old-${index}`} line={row.old} lineNumber={row.oldLine} type={row.type} side="old" />
                    ))}
                </div>
                <div className="real-diff-pane">
                    <div className="pane-label">UPDATED CODE · {isResolved ? "APPLIED SOURCE" : "PROPOSED PATCH"}</div>
                    {diffRows.map((row, index) => (
                        <DiffCell key={`new-${index}`} line={row.new} lineNumber={row.newLine} type={row.type} side="new" />
                    ))}
                </div>
            </div>

            <div className="patch-reason">
                <div className="reason-icon"><ShieldAlert size={16} /></div>
                <div>
                    <strong>Why CodeGuard {isResolved ? "applied" : "proposes"} this</strong>
                    <p>{selectedPatch.reason || fix.reason || "The generated patch is based on evidence collected during investigation."}</p>
                </div>
            </div>

            {testPatch && (
                <div className="regression-test-banner">
                    <TestTube2 size={17} />
                    <div>
                        <strong>Regression test included</strong>
                        <p>{testPatch.file} — this test validates the defect fix.</p>
                    </div>
                </div>
            )}

            {isResolved ? (
                <div className="patch-safety" style={{ color: "#34d399", background: "rgba(16, 185, 129, 0.1)", borderColor: "rgba(16, 185, 129, 0.3)" }}>
                    <CheckCircle2 size={15} /> Patch approved, validated, and committed to the project repository.
                </div>
            ) : (
                <div className="patch-safety">
                    <Check size={15} /> Human approval is required before this patch bundle can modify the repository.
                </div>
            )}

            {onReject && (
                <div className="patch-review-actions">
                    <div>
                        <strong>{isResolved ? "Need a better fix or more edge cases?" : "Not the right fix?"}</strong>
                        <p>
                            {isResolved
                                ? "Guide CodeGuard with edge cases or requirements. It will re-investigate the updated repository and generate an improved patch plus regression tests."
                                : "Reject the entire multi-file patch with feedback. CodeGuard will re-investigate and generate a new source fix plus regression test."}
                        </p>
                    </div>
                    <button className="reject-button" onClick={onReject} disabled={rejecting}>
                        {rejecting ? "Submitting feedback..." : isResolved ? "Improve Patch with AI" : "Reject & Ask AI to Retry"}
                    </button>
                </div>
            )}
        </section>
    );
}

export default PatchViewer;
