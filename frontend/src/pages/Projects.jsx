import { useEffect, useMemo, useState } from "react";
import {
    ChevronDown, ChevronRight, File, Folder, FolderOpen, RefreshCw,
    Search, Code2, FileText, X, Plus, GitBranch, GitPullRequest, HardDrive, Check,
    AlertCircle, Upload, FileArchive, FileCode2
} from "lucide-react";
import {
    getProjects, getProject, getProjectTree, getProjectFile,
    getProjectSummary, updateProjectFile, createProject,
    uploadProjectWorkspace, saveProjectFiles
} from "../api/codeGuardApi";

const KEYWORDS = new Set([
    "abstract", "as", "async", "await", "break", "case", "catch", "class", "const", "continue",
    "def", "default", "delete", "do", "else", "enum", "extends", "finally", "for", "from", "function",
    "if", "implements", "import", "in", "interface", "let", "new", "package", "private", "protected",
    "public", "return", "static", "super", "switch", "this", "throw", "try", "typeof", "var", "void",
    "while", "with", "yield", "using", "namespace", "record", "throws", "instanceof", "of"
]);
const TYPES = new Set(["String", "Integer", "Long", "Boolean", "Object", "Array", "List", "Map", "Set", "Promise", "Response", "Date"]);
const LITERALS = new Set(["true", "false", "null", "undefined", "None", "True", "False"]);

function tokeniseLine(line, language) {
    const tokens = [];
    const regex = /(\/\/.*|\/\*.*\*\/|#.*|<!--.*-->|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*\b|===|!==|=>|==|!=|<=|>=|&&|\|\||\+\+|--|\+=|-=|\*=|\/=|[{}()[\].,:;?+\-*\/%=<>!&|])/g;
    let last = 0;
    let match;
    while ((match = regex.exec(line))) {
        if (match.index > last) tokens.push({ type: "plain", value: line.slice(last, match.index) });
        const value = match[0];
        let type = "plain";
        const lower = (language || "").toLowerCase();
        if (/^(\/\/|\/\*|#|<!--)/.test(value)) type = "comment";
        else if (/^[\"'`]/.test(value)) type = "string";
        else if (/^\d/.test(value)) type = "number";
        else if (KEYWORDS.has(value)) type = "keyword";
        else if (TYPES.has(value)) type = "type";
        else if (LITERALS.has(value)) type = "literal";
        else if (/^[A-Za-z_$]/.test(value) && /\s*\(/.test(line.slice(regex.lastIndex))) type = "function";
        else if (lower.includes("html") || lower.includes("xml") || lower.includes("jsx") || lower.includes("tsx")) {
            if (/^<\/?[A-Za-z]/.test(value)) type = "tag";
        }
        if (/^[{}()[\].,:;?+\-*\/%=<>!&|]/.test(value)) type = "operator";
        tokens.push({ type, value });
        last = regex.lastIndex;
    }
    if (last < line.length) tokens.push({ type: "plain", value: line.slice(last) });
    return tokens;
}

function HighlightedCode({ content, language }) {
    const lines = String(content ?? "").split("\n");
    return (
        <div className="syntax-code">
            {lines.map((line, index) => (
                <div className="code-row" key={`${index}-${line}`}>
                    <span className="code-line-number">{index + 1}</span>
                    <code>
                        {tokeniseLine(line, language).map((token, tokenIndex) => (
                            <span key={`${index}-${tokenIndex}`} className={`syntax-${token.type}`}>{token.value}</span>
                        ))}
                    </code>
                </div>
            ))}
        </div>
    );
}

function TreeNode({ node, level, selected, onSelect, refreshKey }) {
    const [open, setOpen] = useState(false);
    const [children, setChildren] = useState([]);
    const [loading, setLoading] = useState(false);
    const isDir = node.type === "directory";

    async function toggle() {
        if (!isDir) return;
        if (!open && children.length === 0) {
            setLoading(true);
            try { setChildren(await getProjectTree(node.projectId, node.path)); } finally { setLoading(false); }
        }
        setOpen(v => !v);
    }

    useEffect(() => {
        if (!isDir || !open) return;
        setLoading(true);
        getProjectTree(node.projectId, node.path).then(setChildren).finally(() => setLoading(false));
    }, [refreshKey]);

    return (
        <div>
            <button className={`project-tree-row ${selected === node.path ? "selected" : ""}`} style={{ paddingLeft: 12 + level * 18 }} onClick={isDir ? toggle : () => onSelect(node)}>
                {isDir ? (open ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : <span className="tree-spacer" />}
                {isDir ? (open ? <FolderOpen size={15} /> : <Folder size={15} />) : <File size={14} />}
                <span className="tree-name">{node.name}</span>
                {node.modified && <span className="tree-modified">M</span>}
                {loading && <span className="tree-loading">…</span>}
            </button>
            {open && children.map(child => <TreeNode key={child.path} node={{ ...child, projectId: node.projectId }} level={level + 1} selected={selected} onSelect={onSelect} refreshKey={refreshKey} />)}
        </div>
    );
}

function Projects({ initialProjectId }) {
    const [projects, setProjects] = useState([]);
    const [projectId, setProjectId] = useState(initialProjectId || null);
    const [root, setRoot] = useState([]);
    const [selectedPath, setSelectedPath] = useState("");
    const [file, setFile] = useState(null);
    const [originalContent, setOriginalContent] = useState("");
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState("");
    const [saving, setSaving] = useState(false);
    const [summary, setSummary] = useState(null);
    const [query, setQuery] = useState("");
    const [sort, setSort] = useState("name");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);

    // Modal state for connecting a new repository
    const [showModal, setShowModal] = useState(false);
    const [connType, setConnType] = useState("local"); // "local", "github", "upload", "paste"
    const [uploadedFiles, setUploadedFiles] = useState([]);
    const [pastePath, setPastePath] = useState("src/app.py");
    const [pasteContent, setPasteContent] = useState("");
    const [showNewFileModal, setShowNewFileModal] = useState(false);
    const [newFilePath, setNewFilePath] = useState("");
    const [newFileContent, setNewFileContent] = useState("");
    const [creatingFile, setCreatingFile] = useState(false);
    const [name, setName] = useState("");
    const [repoPath, setRepoPath] = useState("");
    const [gitUrl, setGitUrl] = useState("");
    const [baseBranch, setBaseBranch] = useState("main");
    const [connecting, setConnecting] = useState(false);
    const [connectError, setConnectError] = useState("");
    const [connectSuccess, setConnectSuccess] = useState("");

    function handleFileSelect(e) {
        const list = Array.from(e.target.files || []);
        if (!list.length) return;
        setUploadedFiles(list);
        const first = list[0];
        if (!name) {
            const raw = first.webkitRelativePath ? first.webkitRelativePath.split("/")[0] : first.name;
            const cleanName = raw.replace(/\.(zip|tar\.gz|tar|gz|tgz)$/i, "").replace(/[-_]/g, " ");
            setName(cleanName.charAt(0).toUpperCase() + cleanName.slice(1));
        }
    }

    async function loadProjects() {
        setLoading(true); setError("");
        try {
            const list = await getProjects();
            setProjects(list);
            const id = projectId || list[0]?.id;
            if (id) setProjectId(id);
        } catch (e) { setError(e.message || "Unable to load projects."); }
        finally { setLoading(false); }
    }

    async function loadProject(id) {
        if (!id) return;
        setError(""); setFile(null); setSelectedPath("");
        try {
            const [, tree, stats] = await Promise.all([getProject(id), getProjectTree(id, ""), getProjectSummary(id)]);
            setRoot(tree.map(n => ({ ...n, projectId: id })));
            setSummary(stats);
        } catch (e) { setError(e.message || "Unable to inspect repository."); }
    }

    useEffect(() => { loadProjects(); }, []);
    useEffect(() => { if (projectId) loadProject(projectId); }, [projectId, refreshKey]);

    const selectedProject = projects.find(p => p.id === projectId);
    const isGithub = selectedProject?.gitProvider === "GITHUB" || (selectedProject?.gitRepositoryUrl && selectedProject.gitRepositoryUrl.includes("github.com"));

    const filteredRoot = useMemo(() => {
        const q = query.trim().toLowerCase();
        const items = q ? root.filter(n => n.name.toLowerCase().includes(q) || n.path.toLowerCase().includes(q)) : [...root];
        return items.sort((a, b) => {
            if (sort === "type") return a.type.localeCompare(b.type) || a.name.localeCompare(b.name);
            if (sort === "modified") return Number(b.modified) - Number(a.modified) || a.name.localeCompare(b.name);
            return a.name.localeCompare(b.name);
        });
    }, [root, query, sort]);

    async function openFile(node) {
        setSelectedPath(node.path);
        setEditing(false);
        try {
            const nextFile = await getProjectFile(projectId, node.path);
            setFile(nextFile);
            setOriginalContent(nextFile.content || "");
            setDraft(nextFile.content || "");
        } catch (e) { setError(e.message || "Unable to read file."); }
    }

    function startEditing() {
        setError("");
        setDraft(file?.content || "");
        setEditing(true);
    }

    function cancelEditing() {
        if (draft !== originalContent && !window.confirm("Discard your unsaved changes?")) return;
        setDraft(originalContent);
        setEditing(false);
    }

    async function saveFile() {
        if (!file || !selectedPath || saving) return;
        if (draft === originalContent) { setEditing(false); return; }
        if (!window.confirm(`Save changes to ${selectedPath}? This writes directly to the registered repository.`)) return;
        setSaving(true);
        setError("");
        try {
            const updated = await updateProjectFile(projectId, selectedPath, draft);
            setFile(updated);
            setOriginalContent(updated.content || draft);
            setDraft(updated.content || draft);
            setEditing(false);
            setRefreshKey(v => v + 1);
        } catch (e) {
            setError(e.message || "Unable to save file.");
        } finally {
            setSaving(false);
        }
    }

    async function handleSaveNewFile(e) {
        e.preventDefault();
        if (!projectId || !newFilePath.trim()) return;
        setCreatingFile(true);
        setError("");
        try {
            await saveProjectFiles(projectId, [{ path: newFilePath.trim(), content: newFileContent }]);
            setShowNewFileModal(false);
            const createdPath = newFilePath.trim();
            setNewFilePath("");
            setNewFileContent("");
            setRefreshKey(v => v + 1);
            await openFile({ path: createdPath });
        } catch (err) {
            setError(err.message || "Unable to create/paste file.");
        } finally {
            setCreatingFile(false);
        }
    }

    async function handleConnectSubmit(e) {
        e.preventDefault();
        setConnectError("");
        setConnectSuccess("");
        if (!name.trim()) {
            setConnectError("Project name is required.");
            return;
        }

        const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
        const calculatedRepoPath = connType === "local"
            ? repoPath.trim()
            : connType === "github"
                ? (repoPath.trim() || null)
                : (repoPath.trim() || `D:/AICodeGuard/repos/${slug}`);

        const calculatedGitUrl = connType === "github"
            ? gitUrl.trim()
            : (gitUrl.trim() || (calculatedRepoPath ? `file://${calculatedRepoPath}` : ""));

        if (connType === "local" && !repoPath.trim()) {
            setConnectError("Local repository directory path is required.");
            return;
        }

        if (connType === "github" && !gitUrl.trim()) {
            setConnectError("GitHub repository URL is required.");
            return;
        }

        if (connType === "upload" && uploadedFiles.length === 0) {
            setConnectError("Please select a project .zip archive or folder to upload.");
            return;
        }

        if (connType === "paste" && (!pastePath.trim() || !pasteContent.trim())) {
            setConnectError("Please enter a file path and paste source code.");
            return;
        }

        setConnecting(true);
        try {
            const payload = {
                name: name.trim(),
                repositoryPath: calculatedRepoPath,
                gitRepositoryUrl: calculatedGitUrl,
                gitProvider: connType === "github" ? "GITHUB" : connType === "upload" ? "ARCHIVE_UPLOAD" : connType === "paste" ? "PASTE_CODE" : "LOCAL",
                gitBaseBranch: baseBranch.trim() || "main",
                technology: "Auto-Detected",
                teamId: 1
            };

            const created = await createProject(payload);
            if (connType === "upload" && uploadedFiles.length > 0) {
                await uploadProjectWorkspace(created.id, uploadedFiles, calculatedRepoPath);
            } else if (connType === "paste") {
                await saveProjectFiles(created.id, [{ path: pastePath.trim(), content: pasteContent }], calculatedRepoPath);
            }

            setConnectSuccess(`Repository "${created.name || name}" connected and ready!`);
            setTimeout(() => {
                setShowModal(false);
                setName("");
                setRepoPath("");
                setGitUrl("");
                setUploadedFiles([]);
                setPastePath("src/app.py");
                setPasteContent("");
                setConnectSuccess("");
                loadProjects();
                if (created?.id) setProjectId(created.id);
                setRefreshKey(v => v + 1);
            }, 900);
        } catch (err) {
            setConnectError(err.message || "Unable to connect repository. Verify path or URL.");
        } finally {
            setConnecting(false);
        }
    }

    return (
        <div className="page project-page">
            <div className="page-header project-page-header">
                <div>
                    <div className="eyebrow">PROJECT WORKSPACE</div>
                    <h1>Projects</h1>
                    <p>Browse registered repositories, upload folders/ZIPs, paste code files, and track active Git branch connections.</p>
                </div>
                <div className="header-actions-group">
                    <button className="ghost-button" onClick={() => setRefreshKey(v => v + 1)}>
                        <RefreshCw size={15} /> Refresh workspace
                    </button>
                    {projectId && (
                        <button className="ghost-button" onClick={() => setShowNewFileModal(true)}>
                            <FileCode2 size={15} /> Paste / Add File
                        </button>
                    )}
                    <button className="btn-primary" onClick={() => setShowModal(true)}>
                        <Plus size={15} /> Connect Repository
                    </button>
                </div>
            </div>

            {error && <div className="page-error">{error}</div>}

            <div className="project-workspace">
                <aside className="project-explorer">
                    <div className="explorer-header">
                        <span>EXPLORER</span><span>{projects.length} PROJECTS</span>
                    </div>
                    <div className="project-selector">
                        <select value={projectId || ""} onChange={e => setProjectId(Number(e.target.value))}>
                            <option value="">Select project</option>
                            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </div>
                    <div className="explorer-search"><Search size={14} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search files" /></div>
                    <div className="explorer-sort"><span>SORT</span><select value={sort} onChange={e => setSort(e.target.value)}><option value="name">Name</option><option value="type">Type</option><option value="modified">Modified</option></select></div>
                    <div className="tree-root">
                        {loading ? <div className="tree-empty">Loading projects…</div> : filteredRoot.length ? filteredRoot.map(node => <TreeNode key={node.path} node={{ ...node, projectId }} level={0} selected={selectedPath} onSelect={openFile} refreshKey={refreshKey} />) : <div className="tree-empty">No files found.</div>}
                    </div>
                </aside>

                <section className="project-editor">
                    <div className="editor-topbar">
                        <div className="editor-breadcrumb">
                            <Code2 size={15} />
                            <span>{selectedProject?.name || "Workspace"}</span>
                            {selectedPath && <><ChevronRight size={13} /><strong>{selectedPath}</strong></>}
                        </div>
                        <div className="editor-status-cluster">
                            <span className="branch-badge" title="Active Git branch">
                                <GitBranch size={12} /> {selectedProject?.gitBaseBranch || "main"}
                            </span>
                            <span className={`repo-type-badge ${isGithub ? "badge-github" : "badge-local"}`}>
                                {isGithub ? <><GitPullRequest size={12} /> GitHub Sync</> : <><HardDrive size={12} /> Local Mount</>}
                            </span>
                            <div className="editor-status">
                                <span className="online-dot" /> Repository connected
                            </div>
                        </div>
                    </div>
                    {file ? (
                        <div className="file-viewer">
                            <div className="file-tab">
                                <FileText size={14} />
                                <strong>{file.name}</strong>
                                {file.path && <span className="file-path-pill">{file.path}</span>}
                                <span>{file.language}</span>
                                {draft !== originalContent && <span className="file-dirty">UNSAVED</span>}
                                <div className="file-actions">
                                    {!editing ? (
                                        <button className="editor-action-button" onClick={startEditing}>Edit</button>
                                    ) : (
                                        <>
                                            <button className="editor-action-button secondary" onClick={cancelEditing} disabled={saving}>Cancel</button>
                                            <button className="editor-action-button primary" onClick={saveFile} disabled={saving || draft === originalContent}>
                                                {saving ? "Saving…" : "Save changes"}
                                            </button>
                                        </>
                                    )}
                                    <button className="editor-close-button" onClick={() => { setFile(null); setEditing(false); }} aria-label="Close file"><X size={14} /></button>
                                </div>
                            </div>
                            {editing ? (
                                <textarea
                                    className="code-editor-textarea"
                                    value={draft}
                                    onChange={e => setDraft(e.target.value)}
                                    spellCheck={false}
                                    aria-label={`${file.name} editable source code`}
                                />
                            ) : (
                                <div className="code-viewer" aria-label={`${file.name} source code`}>
                                    <HighlightedCode content={file.content} language={file.language || "text"} />
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="editor-empty"><Code2 size={42} /><h2>Open a source file</h2><p>Select a file from the repository explorer to inspect its current contents.</p></div>
                    )}
                </section>
            </div>

            {selectedProject && (
                <div className="project-info-grid project-info-grid-wide">
                    <div><span>PROJECT</span><strong>{selectedProject.name}</strong></div>
                    <div><span>TECHNOLOGY</span><strong>{selectedProject.technology || "Auto-Detected"}</strong></div>
                    <div><span>GIT BRANCH</span><strong className="branch-text"><GitBranch size={12} /> {selectedProject.gitBaseBranch || "main"}</strong></div>
                    <div><span>GIT REPO</span><strong className="mono-runtime" title={selectedProject.gitRepositoryUrl}>{isGithub ? selectedProject.gitRepositoryUrl.replace("https://github.com/", "") : "Local Workspace"}</strong></div>
                    <div><span>LOCAL PATH</span><strong className="mono-runtime" title={selectedProject.repositoryPath}>{selectedProject.repositoryPath}</strong></div>
                    <div><span>FILES</span><strong>{summary?.files ?? "—"}</strong></div>
                    <div><span>DIRECTORIES</span><strong>{summary?.directories ?? "—"}</strong></div>
                    <div><span>STATUS</span><strong className="text-success"><Check size={12} /> Live Sync</strong></div>
                </div>
            )}

            {/* Connect Repository Modal */}
            {showModal && (
                <div className="modal-backdrop" onClick={() => !connecting && setShowModal(false)}>
                    <div className="modal-card glass-modal connect-repo-modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <div>
                                <h2>Connect Project Repository</h2>
                                <p className="modal-subtitle">Register a local workspace directory or GitHub remote repository for autonomous patch resolution.</p>
                            </div>
                            <button className="icon-btn" onClick={() => !connecting && setShowModal(false)}>✕</button>
                        </div>

                        {connectError && (
                            <div className="glass-banner glass-banner-error">
                                <AlertCircle size={16} /> {connectError}
                            </div>
                        )}
                        {connectSuccess && (
                            <div className="glass-banner glass-banner-success">
                                <Check size={16} /> {connectSuccess}
                            </div>
                        )}

                        {/* Connection Type Switcher */}
                        <div className="conn-type-tabs">
                            <button
                                type="button"
                                className={`conn-tab ${connType === "local" ? "active" : ""}`}
                                onClick={() => setConnType("local")}
                            >
                                <HardDrive size={15} />
                                <span>Local Folder</span>
                            </button>
                            <button
                                type="button"
                                className={`conn-tab ${connType === "upload" ? "active" : ""}`}
                                onClick={() => setConnType("upload")}
                            >
                                <Upload size={15} />
                                <span>Upload Folder / ZIP</span>
                            </button>
                            <button
                                type="button"
                                className={`conn-tab ${connType === "paste" ? "active" : ""}`}
                                onClick={() => setConnType("paste")}
                            >
                                <FileCode2 size={15} />
                                <span>Paste Code</span>
                            </button>
                            <button
                                type="button"
                                className={`conn-tab ${connType === "github" ? "active" : ""}`}
                                onClick={() => setConnType("github")}
                            >
                                <GitPullRequest size={15} />
                                <span>GitHub</span>
                            </button>
                        </div>

                        <form onSubmit={handleConnectSubmit} className="connect-repo-form">
                            <div className="form-group">
                                <label>Project / Service Name *</label>
                                <input
                                    required
                                    className="glass-input"
                                    placeholder="e.g. Payments Gateway Service"
                                    value={name}
                                    onChange={e => setName(e.target.value)}
                                />
                            </div>

                            <div className="form-group">
                                <label>Base Working Branch</label>
                                <input
                                    className="glass-input"
                                    placeholder="main (default)"
                                    value={baseBranch}
                                    onChange={e => setBaseBranch(e.target.value)}
                                />
                            </div>

                            {connType === "local" ? (
                                <div className="form-group">
                                    <label>Local Directory Mount Path *</label>
                                    <input
                                        required
                                        className="glass-input"
                                        placeholder="e.g. D:/AICodeGuard/test-repo or C:/Projects/payment-service"
                                        value={repoPath}
                                        onChange={e => setRepoPath(e.target.value)}
                                    />
                                    <span className="form-help-text">Direct disk path containing your project code and tests.</span>
                                </div>
                            ) : connType === "github" ? (
                                <>
                                    <div className="form-group">
                                        <label>GitHub Repository URL *</label>
                                        <input
                                            required
                                            className="glass-input"
                                            placeholder="https://github.com/company/payment-service.git"
                                            value={gitUrl}
                                            onChange={e => setGitUrl(e.target.value)}
                                        />
                                        <span className="form-help-text">Repository clone URL for automated branch creation and Pull Requests.</span>
                                    </div>
                                    <div className="form-group">
                                        <label>Local Working Directory Path (Optional)</label>
                                        <input
                                            className="glass-input"
                                            placeholder="Leave blank to use default workspace clone location"
                                            value={repoPath}
                                            onChange={e => setRepoPath(e.target.value)}
                                        />
                                    </div>
                                </>
                            ) : connType === "paste" ? (
                                <>
                                    <div className="form-group">
                                        <label>File Path *</label>
                                        <input
                                            required
                                            className="glass-input"
                                            placeholder="e.g. src/order_service.py or index.js"
                                            value={pastePath}
                                            onChange={e => setPastePath(e.target.value)}
                                        />
                                    </div>
                                    <div className="form-group">
                                        <label>Paste Source Code *</label>
                                        <textarea
                                            required
                                            rows={7}
                                            className="glass-input"
                                            style={{ fontFamily: "monospace", fontSize: "12px", resize: "vertical" }}
                                            placeholder="// Paste your source file content here..."
                                            value={pasteContent}
                                            onChange={e => setPasteContent(e.target.value)}
                                        />
                                    </div>
                                </>
                            ) : (
                                <div className="form-group">
                                    <label>Select Project Folder or .ZIP Archive *</label>
                                    <div className="upload-dropzone" style={{ padding: "18px" }}>
                                        <input
                                            type="file"
                                            accept=".zip"
                                            onChange={handleFileSelect}
                                            id="repo-upload-input"
                                            style={{ display: "none" }}
                                        />
                                        <input
                                            type="file"
                                            webkitdirectory=""
                                            directory=""
                                            multiple
                                            onChange={handleFileSelect}
                                            id="repo-folder-upload-input"
                                            style={{ display: "none" }}
                                        />
                                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "10px" }}>
                                            {uploadedFiles.length > 0 ? (
                                                <div className="upload-file-selected">
                                                    <FileArchive size={26} color="#38bdf8" />
                                                    <div>
                                                        <strong style={{ display: "block", color: "var(--text)" }}>
                                                            {uploadedFiles.length === 1 ? uploadedFiles[0].name : `${uploadedFiles.length} folder files selected`}
                                                        </strong>
                                                        <span style={{ fontSize: "11px", color: "#34d399" }}>Ready to extract into workspace</span>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div className="upload-dropzone-content">
                                                    <Upload size={26} color="#94a3b8" />
                                                    <strong style={{ display: "block", color: "var(--text)", marginTop: "4px" }}>Choose a folder from PC or upload a .zip archive</strong>
                                                </div>
                                            )}
                                            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                                                <button type="button" className="btn-glass" onClick={() => document.getElementById("repo-folder-upload-input")?.click()}>
                                                    <FolderOpen size={14} /> Choose Folder
                                                </button>
                                                <button type="button" className="btn-glass" onClick={() => document.getElementById("repo-upload-input")?.click()}>
                                                    <Upload size={14} /> Choose .ZIP
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                    <span className="form-help-text">All files will be saved in your CodeGuard workspace for AI code inspection and testing.</span>
                                </div>
                            )}

                            <div className="modal-actions" style={{ marginTop: "24px" }}>
                                <button
                                    type="button"
                                    className="btn-glass"
                                    onClick={() => setShowModal(false)}
                                    disabled={connecting}
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="btn-primary"
                                    disabled={connecting}
                                >
                                    {connecting ? "Saving & Connecting…" : "Connect Repository"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {showNewFileModal && (
                <div className="modal-backdrop">
                    <div className="modal-card glass-modal" style={{ maxWidth: "620px", width: "92vw" }}>
                        <div className="modal-header">
                            <div>
                                <div className="eyebrow">PASTE OR CREATE CODE FILE</div>
                                <h2>Add File to {selectedProject?.name || "Project"}</h2>
                            </div>
                            <button className="icon-btn" onClick={() => !creatingFile && setShowNewFileModal(false)}>✕</button>
                        </div>
                        <form onSubmit={handleSaveNewFile} className="connect-repo-form">
                            <div className="form-group">
                                <label>Relative File Path *</label>
                                <input
                                    required
                                    className="glass-input"
                                    placeholder="e.g. src/order_service.py or tests/test_order.py"
                                    value={newFilePath}
                                    onChange={e => setNewFilePath(e.target.value)}
                                />
                            </div>
                            <div className="form-group">
                                <label>File Source Code *</label>
                                <textarea
                                    required
                                    rows={10}
                                    className="glass-input"
                                    style={{ fontFamily: "monospace", fontSize: "12px", resize: "vertical" }}
                                    placeholder="// Paste source code here..."
                                    value={newFileContent}
                                    onChange={e => setNewFileContent(e.target.value)}
                                />
                            </div>
                            <div className="modal-actions" style={{ marginTop: "16px" }}>
                                <button type="button" className="btn-glass" onClick={() => setShowNewFileModal(false)} disabled={creatingFile}>Cancel</button>
                                <button type="submit" className="btn-primary" disabled={creatingFile}>
                                    {creatingFile ? "Saving File…" : "Save File to Project"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default Projects;
