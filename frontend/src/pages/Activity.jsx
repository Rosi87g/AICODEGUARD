import { useEffect, useMemo, useState } from "react";
import { Activity as ActivityIcon, CheckCircle2, Clock3, Search, ShieldAlert, Wrench, XCircle } from "lucide-react";
import { getIncidents, getIncidentHistory } from "../api/codeGuardApi";

const iconFor = action => {
    if (action?.includes("RESOLVED") || action?.includes("PASSED")) return CheckCircle2;
    if (action?.includes("PATCH")) return Wrench;
    if (action?.includes("INVESTIGATION")) return Search;
    if (action?.includes("FAILED")) return XCircle;
    return Clock3;
};

function Activity({ onOpenIncident }) {
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState("");
    useEffect(() => {
        (async () => {
            try {
                const incidents = await getIncidents();
                const recent = (Array.isArray(incidents) ? incidents : [])
                    .slice()
                    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
                    .slice(0, 12);
                const histories = await Promise.all(recent.map(async incident => {
                    const history = await getIncidentHistory(incident.id);
                    return (Array.isArray(history) ? history : []).map(event => ({ ...event, incident }));
                }));
                setEvents(histories.flat().sort((a,b) => new Date(b.createdAt) - new Date(a.createdAt)));
            } finally { setLoading(false); }
        })();
    }, []);
    const filtered = useMemo(() => events.filter(e => !query || `${e.action} ${e.details} ${e.incident.title} ${e.incident.id}`.toLowerCase().includes(query.toLowerCase())), [events, query]);
    return (
        <div className="page">
            <div className="page-header"><div><div className="eyebrow">ENGINEERING ACTIVITY</div><h1>Activity</h1><p>A complete operational stream for incidents being investigated, approved, patched, validated and resolved.</p></div><div className="live-pill"><span /> LIVE EVENT STREAM</div></div>
            <div className="activity-toolbar"><div className="explorer-search"><Search size={14}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search activity"/></div><div className="activity-total">{filtered.length} recorded events</div></div>
            <div className="activity-feed">
                {loading ? <div className="empty-state">Loading operational activity…</div> : filtered.map(event => { const Icon = iconFor(event.action); return <button className="activity-event" key={`${event.incident.id}-${event.id}`} onClick={() => onOpenIncident(event.incident)}><div className="activity-icon"><Icon size={15}/></div><div className="activity-event-main"><div className="activity-event-top"><strong>{event.action.replaceAll("_", " ")}</strong><span>{new Date(event.createdAt).toLocaleString()}</span></div><p>{event.details}</p><div className="activity-incident"><ShieldAlert size={12}/> #{event.incident.id} · {event.incident.title}<span className="activity-status">{event.incident.status}</span></div></div><Clock3 size={14} className="activity-arrow"/></button>; })}
            </div>
        </div>
    );
}
export default Activity;
