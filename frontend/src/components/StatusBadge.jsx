const STATUS_LABELS = {
    CREATED: "NEW",
    ASSIGNED: "ASSIGNED",
    INVESTIGATING: "INVESTIGATING",
    ROOT_CAUSE_IDENTIFIED: "ROOT CAUSE FOUND",
    PATCH_GENERATED: "PATCH READY",
    AWAITING_APPROVAL: "AWAITING APPROVAL",
    PATCH_APPLIED: "PATCH APPLIED",
    VALIDATING: "VALIDATING",
    RESOLVED: "RESOLVED",
    ALREADY_RESOLVED: "ALREADY RESOLVED",
    INVESTIGATION_FAILED: "INVESTIGATION FAILED",
    PATCH_FAILED: "PATCH FAILED",
    VALIDATION_FAILED: "VALIDATION FAILED",
};

function StatusBadge({ status }) {
    const normalized = String(status || "UNKNOWN").toUpperCase();
    const tone = normalized.includes("FAILED")
        ? "danger"
        : normalized === "RESOLVED" || normalized === "ALREADY_RESOLVED"
            ? "success"
            : normalized === "AWAITING_APPROVAL" || normalized === "PATCH_GENERATED"
                ? "warning"
                : normalized === "INVESTIGATING" || normalized === "VALIDATING"
                    ? "info"
                    : "neutral";

    return (
        <span className={`status-badge ${tone}`}>
            <span className="status-badge-dot" />
            {STATUS_LABELS[normalized] || normalized.replaceAll("_", " ")}
        </span>
    );
}

export default StatusBadge;
