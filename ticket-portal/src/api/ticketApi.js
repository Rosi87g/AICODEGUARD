const API_BASE = "http://localhost:8081/api";

async function request(endpoint, options = {}) {
  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Accept: "application/json",
      ...(options.headers || {})
    }
  });

  const type = res.headers.get("content-type") || "";
  const data = type.includes("application/json") ? await res.json() : await res.text();
  if (!res.ok) {
    throw new Error(typeof data === "string" ? data : data?.message || data?.error || `Request failed: ${res.status}`);
  }
  return data;
}

export const getProjects = () => request("/projects");

export const submitCustomerTicket = (ticketData) =>
  request("/tickets", {
    method: "POST",
    body: JSON.stringify(ticketData),
  });

export const trackTicketByNumber = (ticketNumber) =>
  request(`/tickets/track/${encodeURIComponent(ticketNumber.trim())}`);

export const trackTicketsByEmail = (email) =>
  request(`/tickets/track?email=${encodeURIComponent(email.trim())}`);
