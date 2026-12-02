const API = "http://localhost:8081/api/auth";

async function call(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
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

export const signup = (data) => call("/signup", { method: "POST", body: JSON.stringify({ ...data, role: "HR" }) });
export const verifySignupOtp = (email, otp) => call("/signup/verify-otp", { method: "POST", body: JSON.stringify({ email, otp }) });
export const resendSignupOtp = (email) => call("/signup/resend-otp", { method: "POST", body: JSON.stringify({ email }) });
export const login = (data) => call("/login", { method: "POST", body: JSON.stringify(data) });
export const verifyLoginOtp = (email, otp) => call("/login/verify-otp", { method: "POST", body: JSON.stringify({ email, otp }) });
export const logout = () => {
  const token = getToken();
  if (token) {
    call("/logout", { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
  }
  clearAuth();
};
export const getMe = () => call("/me", { headers: { Authorization: `Bearer ${getToken()}` } });

export const getToken = () => localStorage.getItem("hr-portal-token");
export const getUser = () => {
  try {
    return JSON.parse(localStorage.getItem("hr-portal-user") || "null");
  } catch {
    return null;
  }
};
export const saveAuth = (r) => {
  localStorage.setItem("hr-portal-token", r.token);
  localStorage.setItem("hr-portal-user", JSON.stringify(r));
};
export const clearAuth = () => {
  localStorage.removeItem("hr-portal-token");
  localStorage.removeItem("hr-portal-user");
};
