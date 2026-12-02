function StatCard({
    label,
    value,
    description,
    icon: Icon,
    variant = "default"
}) {
    return (
        <div className="stat-card">

            <div className={`stat-icon ${variant}`}>
                <Icon size={20} />
            </div>

            <div className="stat-content">

                <div className="stat-label">
                    {label}
                </div>

                <div className="stat-value">
                    {value}
                </div>

                <div className="stat-description">
                    {description}
                </div>

            </div>

        </div>
    );
}

export default StatCard;