import { ArrowUpRight, Bug, Clock3 } from "lucide-react";
import StatusBadge from "./StatusBadge";

function IncidentCard({ incident, onOpen }) {
    const severity = String(incident.severity || "MEDIUM").toUpperCase();
    const priority = String(incident.priority || "-").toUpperCase();

    return (
        <button type="button" className="incident-card" onClick={() => onOpen(incident)}>
            <div className="incident-main">
                <div className="incident-icon"><Bug size={20} /></div>
                <div className="incident-info">
                    <div className="incident-title-row">
                        <h3>{incident.title}</h3>
                        <span className="incident-id">#{incident.id}</span>
                    </div>
                    <p>{incident.description}</p>
                    <div className="incident-meta">
                        <span><Clock3 size={14} />{new Date(incident.createdAt).toLocaleString()}</span>
                        <span className={`severity ${severity.toLowerCase()}`}>{severity}</span>
                        <span>Priority {priority}</span>
                        <span>{incident.projectName || "Unknown project"}</span>
                    </div>
                </div>
            </div>
            <div className="incident-right">
                <StatusBadge status={incident.status} />
                <span className="arrow-button"><ArrowUpRight size={19} /></span>
            </div>
        </button>
    );
}

export default IncidentCard;
