import { useState, useRef, useEffect } from "react";
import { Bell, Moon, Search, Sun, Zap, User, Settings, LogOut, ShieldCheck } from "lucide-react";
import { getUser } from "../auth/auth";

function Topbar({ theme, onToggleTheme, onLogout, onSettings }) {
    const user = getUser() || {};
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const dropdownRef = useRef(null);

    useEffect(() => {
        function handleClickOutside(e) {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
                setDropdownOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const userInitial = user.name ? user.name[0].toUpperCase() : "D";

    return (
        <header className="topbar">
            <div className="breadcrumb">
                <span className="breadcrumb-muted">CodeGuard</span>
                <span>/</span>
                <strong>Engineering Operations</strong>
            </div>

            <div className="topbar-right">
                <div className="runtime-indicator">
                    <span className="pulse-dot" />
                    <Zap size={14} /> 6 agents online
                </div>

                <button
                    className="theme-switch-glass"
                    onClick={onToggleTheme}
                    title={theme === "dark" ? "Switch to Crystal Light Glass" : "Switch to Obsidian Dark Glass"}
                    aria-label="Toggle theme"
                >
                    {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
                    <span className="theme-switch-label">{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
                </button>

                <button className="icon-button" aria-label="Notifications"><Bell size={16} /></button>

                {/* Developer Profile Dropdown */}
                <div className="profile-dropdown-wrapper" ref={dropdownRef}>
                    <button
                        className="avatar-btn"
                        onClick={() => setDropdownOpen(!dropdownOpen)}
                        aria-label="Developer Menu"
                    >
                        <div className="avatar-glass">{userInitial}</div>
                        <div className="avatar-label-col">
                            <span className="avatar-user-name">{user.name || "Developer"}</span>
                            <span className="avatar-user-role">DEVELOPER</span>
                        </div>
                    </button>

                    {dropdownOpen && (
                        <div className="glass-dropdown">
                            <div className="dropdown-user-header">
                                <div className="dropdown-avatar">{userInitial}</div>
                                <div>
                                    <div className="dropdown-name">{user.name || "Developer"}</div>
                                    <div className="dropdown-email">{user.email || "developer@company.com"}</div>
                                    <div className="dropdown-badge">
                                        <ShieldCheck size={11} /> {user.employeeCode || "EMP-DEV"}
                                    </div>
                                </div>
                            </div>

                            <div className="dropdown-divider" />

                            <button
                                className="dropdown-item"
                                onClick={() => {
                                    setDropdownOpen(false);
                                    if (onSettings) onSettings();
                                }}
                            >
                                <Settings size={15} /> Developer Settings
                            </button>

                            <button
                                className="dropdown-item dropdown-logout"
                                onClick={() => {
                                    setDropdownOpen(false);
                                    if (onLogout) onLogout();
                                }}
                            >
                                <LogOut size={15} /> Sign Out
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </header>
    );
}

export default Topbar;
