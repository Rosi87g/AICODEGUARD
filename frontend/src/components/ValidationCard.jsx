import { CheckCircle2, Terminal, XCircle } from "lucide-react";

function ValidationCard({ validation }) {
    if (!validation) return null;
    const passed = validation.status === "VALIDATION_PASSED";
    const command = validation.command || validation.validation_results?.[0]?.command || "Automated project validation";
    const rawOutput = (
        validation.stdout ||
        validation.output ||
        validation.validation_results?.map((r) => r.stdout || r.output).filter(Boolean).join("\n") ||
        ""
    ).trim();

    return (
        <section className="analysis-card validation-card">
            <div className="section-card-header">
                <div className="section-title-group">
                    <div className={`section-icon ${passed ? "success-icon" : "error-icon"}`}>
                        {passed ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
                    </div>
                    <div>
                        <h3>Validation</h3>
                        <p>
                            Post-patch verification performed against the project
                            {validation.validation_type ? ` (${validation.validation_type})` : ""}
                        </p>
                    </div>
                </div>
                <span className={`validation-status ${passed ? "passed" : "failed"}`}>
                    {passed ? "VALIDATION PASSED" : validation.status}
                </span>
            </div>
            <div className="validation-grid">
                <div><span>Tests run</span><strong>{validation.tests_run ?? 0}</strong></div>
                <div><span>Passed</span><strong className="text-success">{validation.tests_passed ?? 0}</strong></div>
                <div><span>Failed</span><strong className="text-error">{validation.tests_failed ?? 0}</strong></div>
                <div><span>Exit code</span><strong>{validation.exit_code ?? 0}</strong></div>
            </div>
            {(validation.note || validation.reason) && (
                <div className="validation-result" style={{ marginTop: "8px" }}>
                    <div>
                        <strong>Details</strong>
                        <span>{validation.note || validation.reason}</span>
                    </div>
                </div>
            )}
            {validation.validation_results?.map((item, index) => (
                <div className="validation-result" key={index}>
                    <div>
                        <strong>{item.validation_type}</strong>
                        <span>{item.reason || item.note || `${item.tests_passed ?? 0}/${item.tests_run ?? 0} passed`}</span>
                    </div>
                    <b className={item.status === "VALIDATION_PASSED" ? "ok" : "warn"}>{item.status}</b>
                </div>
            ))}
            <div className="command-box"><Terminal size={15} /><code>{command}</code></div>
            {rawOutput && (
                <details style={{ marginTop: "10px" }}>
                    <summary style={{ cursor: "pointer", fontSize: "12px", fontWeight: 600, color: "#94a3b8" }}>
                        Test Runner Output
                    </summary>
                    <pre style={{
                        marginTop: "8px",
                        padding: "10px 12px",
                        borderRadius: "8px",
                        background: "rgba(9, 14, 28, 0.8)",
                        border: "1px solid rgba(148, 163, 184, 0.15)",
                        fontSize: "11.5px",
                        color: "#cbd5e1",
                        overflowX: "auto",
                        maxHeight: "240px",
                        whiteSpace: "pre-wrap",
                    }}>{rawOutput}</pre>
                </details>
            )}
        </section>
    );
}

export default ValidationCard;
