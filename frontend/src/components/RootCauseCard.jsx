import { AlertTriangle, ShieldCheck } from "lucide-react";

function RootCauseCard({ rootCause, fallbackConfidence, fallbackEvidence }) {
    if (!rootCause) return null;
    const isString = typeof rootCause === "string";
    const text = isString ? rootCause : (rootCause.root_cause || rootCause.summary || "");
    const rawConf = (!isString ? rootCause.confidence : null) ?? fallbackConfidence ?? 0;
    const confidence = rawConf > 1 ? Math.round(rawConf) : Math.round(rawConf * 100);
    const evidenceList = (!isString ? rootCause.evidence : null) || fallbackEvidence || [];

    return (
        <div className="analysis-card">
            <div className="section-card-header">
                <div className="section-title-group"><div className="section-icon root-icon"><AlertTriangle size={18} /></div><div><h3>Root Cause</h3><p>Evidence-backed technical diagnosis</p></div></div>
                <div className="confidence"><ShieldCheck size={15} /> {confidence}% confidence</div>
            </div>
            <div className="root-cause-text">{text}</div>
            <div className="confidence-bar"><div className="confidence-fill" style={{ width: `${confidence}%` }} /></div>
            {evidenceList?.length > 0 && (
                <div className="evidence-list">
                    <div className="evidence-title">Evidence collected ({evidenceList.length})</div>
                    {evidenceList.slice(0, 5).map((item, index) => (
                        <div className="evidence-item" key={index}>
                            <span>{item.source || (item.file ? `${item.file}${item.line ? `:${item.line}` : ""}` : "Code Evidence")}</span>
                            <p>{item.details || item.message || item.content}</p>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

export default RootCauseCard;
