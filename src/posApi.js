// posApi.js - Small helpers for the v2 screens (customers, stock and product editing).
// Uses the same server address as Login, so the token always matches the server.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

export class PosApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "PosApiError";
    this.status = status; // 0 means there was no usable reply from the server
  }
}

// The backend sends "message" as one text or as a list of texts
const readErrorMessage = (status, data) => {
  if (status === 401) {
    return "Your login has expired. Please log out and log in again.";
  }
  if (status === 403) {
    return "You do not have permission to do this. Please ask an admin.";
  }
  const message = data?.message;
  if (Array.isArray(message) && message.length > 0) return message.join("\n");
  if (typeof message === "string" && message.trim()) return message;
  if (status === 409) {
    return "Someone else changed this at the same time. Please try again.";
  }
  return `The server could not complete this (error ${status}). Please try again.`;
};

const request = async (path, options) => {
  const token = localStorage.getItem("access_token");
  let response;
  let data;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(token && { Authorization: `Bearer ${token}` }),
      },
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new PosApiError(
      "Cannot reach the server. Please check the connection and try again.",
      0
    );
  }

  try {
    data = await response.json();
  } catch (error) {
    if (error.name === "AbortError") throw error;
    if (response.ok) {
      throw new PosApiError("The server sent a reply that could not be read.", 0);
    }
  }

  if (!response.ok) {
    throw new PosApiError(readErrorMessage(response.status, data), response.status);
  }
  return data;
};

export const getJson = (path, { signal } = {}) =>
  request(path, { method: "GET", signal });

export const postJson = (path, body) =>
  request(path, { method: "POST", body: JSON.stringify(body) });

export const isAdmin = () => {
  try {
    return JSON.parse(localStorage.getItem("employee"))?.role === "admin";
  } catch {
    return false;
  }
};

export const formatMoney = (value) =>
  `Rs. ${Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

// Reads typed money. Empty text gives null, never 0. Bad text gives undefined.
export const parseMoney = (text) => {
  const trimmed = String(text ?? "").trim();
  if (trimmed === "") return null;
  return /^\d+(\.\d{1,2})?$/.test(trimmed) ? Number(trimmed) : undefined;
};

// Reads a typed whole number. Empty text gives null. Bad text gives undefined.
export const parseWholeNumber = (text) => {
  const trimmed = String(text ?? "").trim();
  if (trimmed === "") return null;
  return /^\d+$/.test(trimmed) ? Number(trimmed) : undefined;
};
