import React, { useState, useEffect } from "react";
import Navbar from "./components/Navbar";
import RaiseTicket from "./pages/RaiseTicket";
import TrackTicket from "./pages/TrackTicket";
import MyHistory from "./pages/MyHistory";
import "./styles/portal.css";

export default function App() {
  const [tab, setTab] = useState("report");
  const [trackNumber, setTrackNumber] = useState("");
  const [recentCount, setRecentCount] = useState(0);

  const updateCount = () => {
    try {
      const stored = JSON.parse(localStorage.getItem("customer_reported_tickets") || "[]");
      setRecentCount(stored.length);
    } catch {
      setRecentCount(0);
    }
  };

  useEffect(() => {
    updateCount();
  }, [tab]);

  const handleTrackTicket = (ticketNum) => {
    setTrackNumber(ticketNum);
    setTab("track");
  };

  return (
    <div className="portal-shell">
      <Navbar
        activeTab={tab}
        onSelectTab={(newTab) => {
          setTab(newTab);
          if (newTab !== "track") setTrackNumber("");
        }}
        recentCount={recentCount}
      />

      <main className="portal-content">
        {tab === "report" && (
          <RaiseTicket onTrackTicket={handleTrackTicket} />
        )}

        {tab === "track" && (
          <TrackTicket initialTicketNumber={trackNumber} />
        )}

        {tab === "history" && (
          <MyHistory onTrackTicket={handleTrackTicket} />
        )}
      </main>
    </div>
  );
}
