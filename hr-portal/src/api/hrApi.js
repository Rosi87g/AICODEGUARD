import { getToken } from "../auth/auth";

const API_BASE = "http://localhost:8081/api";

async function request(endpoint, options = {}) {
  const token = getToken();
  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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

export const getTickets = (params = {}) => {
  const q = new URLSearchParams();
  if (params.status && params.status !== "ALL") q.append("status", params.status);
  if (params.priority && params.priority !== "ALL") q.append("priority", params.priority);
  const qs = q.toString();
  return request(`/tickets${qs ? "?" + qs : ""}`);
};

export const getTicket = (id) => request(`/tickets/${id}`);

export const triageTicket = (id, data) =>
  request(`/tickets/${id}/triage`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });

export const assignTicket = (id, data) =>
  request(`/tickets/${id}/assign`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });

export const updateTicketStatus = (id, status) =>
  request(`/tickets/${id}/status?value=${encodeURIComponent(status)}`, {
    method: "PATCH",
  });

export const resolveTicket = (id, resolutionMessage) =>
  request(`/tickets/${id}/resolve`, {
    method: "PATCH",
    body: JSON.stringify({ resolutionMessage }),
  });

export const getTeams = () => request("/teams");
export const createTeam = (data) =>
  request("/teams", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const getEmployees = () => request("/employees");
export const createEmployee = (data) =>
  request("/employees", {
    method: "POST",
    body: JSON.stringify(data),
  });

export const assignEmployeeTeam = (employeeId, teamId) =>
  request(`/employees/${employeeId}/team`, {
    method: "PATCH",
    body: JSON.stringify({ teamId }),
  });

export const getProjects = () => request("/projects");
export const createProject = (data) =>
  request("/projects", {
    method: "POST",
    body: JSON.stringify(data),
  });
