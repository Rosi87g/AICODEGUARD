import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Filter, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import { getIncidents } from "../api/codeGuardApi";
import IncidentCard from "../components/IncidentCard";

const STATUS_OPTIONS = [
    ["ALL", "All statuses"], ["CREATED", "New"], ["ASSIGNED", "Assigned"],
    ["INVESTIGATING", "Investigating"], ["ROOT_CAUSE_IDENTIFIED", "Root cause found"],
    ["PATCH_GENERATED", "Patch ready"], ["AWAITING_APPROVAL", "Awaiting approval"],
    ["VALIDATION_FAILED", "Validation failed"], ["PATCH_FAILED", "Patch failed"], ["RESOLVED", "Resolved"]
];

function rank(value, order) { const i = order.indexOf(String(value || "").toUpperCase()); return i < 0 ? 999 : i; }

function Incidents({ onOpenIncident }) {
    const [incidents, setIncidents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [query, setQuery] = useState("");
    const [status, setStatus] = useState("ALL");
    const [priority, setPriority] = useState("ALL");
    const [severity, setSeverity] = useState("ALL");
    const [project, setProject] = useState("ALL");
    const [sort, setSort] = useState("newest");

    async function loadIncidents(isSilent = false) {
        if (!isSilent) setLoading(true);
        if (!isSilent) setError("");
        try {
            const list = await getIncidents();
            setIncidents(Array.isArray(list) ? list : []);
        }
        catch (err) { if (!isSilent) setError(err.message || "Unable to load incidents."); }
        finally { if (!isSilent) setLoading(false); }
    }
    useEffect(() => {
        loadIncidents();
        const interval = setInterval(() => {
            if (!document.hidden) loadIncidents(true);
        }, 8000);
        return () => clearInterval(interval);
    }, []);

    const options = useMemo(() => {
        const safeList = Array.isArray(incidents) ? incidents.filter(Boolean) : [];
        return {
            priorities: [...new Set(safeList.map(i => String(i.priority || "").toUpperCase()).filter(Boolean))].sort(),
            severities: [...new Set(safeList.map(i => String(i.severity || "").toUpperCase()).filter(Boolean))].sort(),
            projects: [...new Map(safeList.filter(i => i.projectId != null).map(i => [i.projectId, i.projectName || `Project ${i.projectId}`])).entries()],
        };
    }, [incidents]);

    const filtered = useMemo(() => {
        const safeList = Array.isArray(incidents) ? incidents.filter(Boolean) : [];
        const needle = query.trim().toLowerCase();
        const result = safeList.filter(i => {
            const haystack = [i.id, i.title, i.description, i.projectName, i.teamName, i.assigneeName].join(" ").toLowerCase();
            return (!needle || haystack.includes(needle))
                && (status === "ALL" || i.status === status)
                && (priority === "ALL" || String(i.priority || "").toUpperCase() === priority)
                && (severity === "ALL" || String(i.severity || "").toUpperCase() === severity)
                && (project === "ALL" || String(i.projectId) === project);
        });
        return result.sort((a, b) => {
            if (sort === "oldest") return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
            if (sort === "priority") return rank(a.priority, ["CRITICAL", "HIGH", "MEDIUM", "LOW"]) - rank(b.priority, ["CRITICAL", "HIGH", "MEDIUM", "LOW"]);
            if (sort === "severity") return rank(a.severity, ["CRITICAL", "HIGH", "MEDIUM", "LOW"]) - rank(b.severity, ["CRITICAL", "HIGH", "MEDIUM", "LOW"]);
            if (sort === "status") return String(a.status || "").localeCompare(String(b.status || ""));
            return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
        });
    }, [incidents, query, status, priority, severity, project, sort]);

    return (
        <div className="page">
            <div className="page-header">
                <div><div className="eyebrow">INCIDENT MANAGEMENT</div><h1>Incidents</h1><p>Existing engineering incidents, live investigation state, patch readiness and resolution history.</p></div>
                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <div className="live-pill"><span /> LIVE FEED</div>
                    <button className="secondary-button" onClick={() => loadIncidents(false)} disabled={loading}><RefreshCw size={16} className={loading ? "spin" : ""} /> Refresh</button>
                </div>
            </div>

            <div className="incident-control-panel">
                <div className="search-field wide-search"><Search size={16} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search title, description, project, team, assignee or incident ID..." /></div>
                <div className="filter-row">
                    <label><span>STATUS</span><select value={status} onChange={e => setStatus(e.target.value)}>{STATUS_OPTIONS.map(([v,l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                    <label><span>PRIORITY</span><select value={priority} onChange={e => setPriority(e.target.value)}><option value="ALL">All priorities</option>{options.priorities.map(v => <option key={v} value={v}>{v}</option>)}</select></label>
                    <label><span>SEVERITY</span><select value={severity} onChange={e => setSeverity(e.target.value)}><option value="ALL">All severities</option>{options.severities.map(v => <option key={v} value={v}>{v}</option>)}</select></label>
                    <label><span>PROJECT</span><select value={project} onChange={e => setProject(e.target.value)}><option value="ALL">All projects</option>{options.projects.map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select></label>
                    <label><span>SORT BY</span><select value={sort} onChange={e => setSort(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="priority">Priority</option><option value="severity">Severity</option><option value="status">Status</option></select></label>
                </div>
                <div className="filter-summary"><SlidersHorizontal size={14} /> <strong>{filtered.length}</strong> shown <span>·</span> <strong>{incidents.length}</strong> total <span>·</span> filters update instantly</div>
            </div>

            {error && <div className="error-banner">{error}</div>}
            <div className="section-header"><div><h2>Incident Queue</h2><p>Open an incident to inspect the complete agent execution, patch, validation and resolution record.</p></div></div>
            {loading ? <div className="empty-state">Loading incidents...</div> : filtered.length === 0 ? <div className="empty-state"><AlertCircle size={32} /><h3>No matching incidents</h3><p>Adjust the filters or wait for a new incident from the connected incident source.</p></div> : <div className="incident-list">{filtered.map(i => <IncidentCard key={i.id} incident={i} onOpen={onOpenIncident} />)}</div>}
        </div>
    );
}
export default Incidents;
