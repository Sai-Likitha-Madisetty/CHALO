import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "",
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("chalo_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export function getErrorMessage(error) {
  const detail = error?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) return detail.map((item) => item.msg).join(", ");
  if (error?.request && !error?.response) return "We couldn't connect just now. Check your connection and try again.";
  return error?.message || "Something went wrong. Please try again.";
}

export function normalizeBus(bus) {
  return {
    ...bus,
    total_seats: Number(bus.total_seats ?? 0),
    available_seats: Number(bus.available_seats ?? 0),
    price_inr: Number(bus.price_inr ?? bus.price ?? 0),
    bus_type: bus.bus_type || "Express",
  };
}

export function normalizeList(payload) {
  if (Array.isArray(payload)) return payload;
  return payload?.items || payload?.buses || payload?.holds || payload?.bookings || [];
}

export const authApi = {
  login: (credentials) => api.post("/api/auth/login", credentials),
  register: (details) => api.post("/api/auth/register", details),
  me: () => api.get("/api/auth/me").then((response) => response.data),
  resetStudentVerification: () => api.post("/api/auth/student-verification/reset").then((response) => response.data),
  requestPasswordReset: (details) => api.post("/api/auth/forgot-password", details),
  resetPassword: (details) => api.post("/api/auth/reset-password", details),
};

export const busApi = {
  list: async () => normalizeList((await api.get("/api/buses")).data).map(normalizeBus),
  hold: (busId, selection) => {
    const payload = Array.isArray(selection)
      ? { seats_count: selection.length, seat_numbers: selection }
      : { seats_count: selection };
    return api.post(`/api/buses/${busId}/hold`, payload).then((response) => response.data);
  },
  create: (details) => api.post("/api/operator/buses", details).then((response) => response.data),
};

export const operatorApi = {
  buses: async () => normalizeList((await api.get("/api/operator/buses")).data).map(normalizeBus),
  createBus: (details) => api.post("/api/operator/buses", details).then((response) => response.data),
  manifest: (busId) => api.get(`/api/operator/buses/${busId}/bookings`).then((response) => response.data),
  updateBus: (busId, details) => api.patch(`/api/operator/buses/${busId}`, details).then((response) => response.data),
};

export const bookingApi = {
  holds: async () => normalizeList((await api.get("/api/holds/me")).data),
  bookings: async () => normalizeList((await api.get("/api/bookings/me")).data),
  confirm: async (holdId, key, details = {}) => {
    const request = () => api.post(
      `/api/holds/${holdId}/confirm`,
      { idempotency_key: key, ...details },
      { headers: { "Idempotency-Key": key } },
    );
    try {
      return (await request()).data;
    } catch (error) {
      const retryable = axios.isAxiosError(error) && (!error.response || error.response.status >= 500);
      if (!retryable) throw error;
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      return (await request()).data;
    }
  },
  cancelHold: (holdId) => api.post(`/api/holds/${holdId}/cancel`).then((response) => response.data),
  cancelBooking: (bookingId, reason) => api.post(`/api/bookings/${bookingId}/cancel`, { reason }).then((response) => response.data),
  submitFeedback: (bookingId, details) => api.post(`/api/bookings/${bookingId}/feedback`, details).then((response) => response.data),
};

export const assistantApi = {
  ask: (message, role) => api.post("/api/assistant/ask", { message, role }).then((response) => response.data),
};

export default api;
