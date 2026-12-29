// posApi.js - Small helpers for the v2 screens (customers, stock and product editing).
// Uses the same server address as Login, so the token always matches the server.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

export class PosApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = "PosApiError";
    this.status = status; // 0 means there was no usable reply from the server
    this.data = data; // the server's reply, for screens that need the details
  }
}

// Backend field names that do not read like the labels on the screens.
// Others are split into words: "firstName" becomes "First name".
const FIELD_NAMES = {
  customerTelephone: "Mobile Number",
  telephone: "Phone number",
  supplierTelephone: "Supplier phone number",
  numPlate: "Number Plate",
  datetime: "Date and Time",
  title: "Job name",
  otHours: "OT hours",
  barCode: "Barcode",
  newBarCode: "Barcode",
  otPayPerHour: "OT rate",
};

const readFieldName = (field) => {
  if (FIELD_NAMES[field]) return FIELD_NAMES[field];
  const words = field
    .replace(/Id$/, "")
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// Turns a line such as "firstName should not be empty" into plain words
const explainLine = (line) =>
  line
    .replace(/^[a-z]\w*(?=\s)/, readFieldName)
    .replace(
      "must be a valid phone number",
      "is not a valid Sri Lankan phone number. Example: 0771234567."
    )
    .replace("must be an integer number", "must be a whole number")
    .replace(
      "must be a number conforming to the specified constraints",
      "must be a number with 2 decimals at most"
    )
    .replace(/must be longer than or equal to (\d+)/, "must have at least $1")
    .replace(/must be shorter than or equal to (\d+)/, "can have at most $1")
    .replace("should not be empty", "cannot be empty");

// The backend sends "message" as one text or as a list of texts
const readErrorMessage = (path, status, data) => {
  const message = data?.message;
  if (status === 401) {
    return path === "/auth/login"
      ? "Wrong username or password."
      : "Your login has expired. Please log out and log in again.";
  }
  if (status === 403 && (!message || message === "Forbidden resource")) {
    return "You do not have permission to do this. Please ask an admin.";
  }
  if (status >= 500) {
    return (
      `The server had a problem and gave no reason (error ${status}). ` +
      "Please check the details and try again."
    );
  }
  if (Array.isArray(message) && message.length > 0) {
    return message.map(explainLine).join("\n");
  }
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
    // Some requests, such as delete, are answered with an empty reply
    const text = await response.text();
    data = text ? JSON.parse(text) : null;
  } catch (error) {
    if (error.name === "AbortError") throw error;
    if (response.ok) {
      throw new PosApiError("The server sent a reply that could not be read.", 0);
    }
  }

  if (!response.ok) {
    throw new PosApiError(
      readErrorMessage(path, response.status, data),
      response.status,
      data
    );
  }
  return data;
};

export const getJson = (path, { signal } = {}) =>
  request(path, { method: "GET", signal });

export const postJson = (path, body, { timeoutMs } = {}) =>
  request(path, {
    method: "POST",
    body: JSON.stringify(body),
    ...(timeoutMs && { signal: AbortSignal.timeout(timeoutMs) }),
  });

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
