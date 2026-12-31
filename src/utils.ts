// The server stores UTC. Everything here uses Sri Lanka time, also when the PC
// is set to another time zone.
import { toSriLankaDay } from "./billHelpers";
import { formatSriLankaTime } from "./paymentHelpers";

/**
 * Converts a Sri Lanka date and time to a UTC string for the server.
 *
 * @param {string} date - Date string in 'YYYY-MM-DD' format.
 * @param {string} time - Time string in 'HH:mm' or 'HH:mm:ss' format.
 * @returns {string|null} UTC ISO string, or null if date is missing.
 *
 * @example
 * formatDateToISO('2025-07-12', '14:30'); // '2025-07-12T09:00:00.000Z'
 */
export function formatDateToISO(date, time) {
  console.log(date, time);
  if (!date) return null;
  const parsed = new Date(`${date}T${time}+05:30`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("The date is not correct. The year must have 4 digits.");
  }
  return parsed.toISOString();
}

/**
 * Converts a Sri Lanka date and time to a JavaScript Date object.
 *
 * @param {string} date - Date string in 'YYYY-MM-DD' format.
 * @param {string} time - Time string in 'HH:mm' or 'HH:mm:ss' format.
 * @returns {Date|undefined} JavaScript Date object or undefined if date is missing.
 *
 * @example
 * formatDateToISODate('2025-07-12', '14:30'); // Date for 14:30 in Sri Lanka
 */
export function formatDateToISODate(date, time) {
  if (!date) return undefined;
  return new Date(`${date}T${time}+05:30`);
}

/**
 * Formats a Date object to a Sri Lanka time string in 'HH:mm' format.
 *
 * @param {Date} date - JavaScript Date object.
 * @returns {string} Time string in 'HH:mm' format.
 *
 * @example
 * formatDateToTime(new Date('2025-07-12T09:00:00Z')) // '14:30'
 */
export function formatDateToTime(date) {
  return formatSriLankaTime(date).slice(11);
}

/**
 * Gets today's date in Sri Lanka in 'YYYY-MM-DD' format.
 *
 * @returns {string} Today's date string in 'YYYY-MM-DD' format.
 *
 * @example
 * getTodayDate(); // e.g., '2025-07-12'
 */
export function getTodayDate() {
  return toSriLankaDay(new Date());
}

/**
 * Formats a Date object to a Sri Lanka date-time string 'YYYY-MM-DD HH:mm'.
 *
 * @param {Date} date - JavaScript Date object.
 * @returns {string} Date-time string in 'YYYY-MM-DD HH:mm' format, or empty string if date is falsy.
 *
 * @example
 * formatDateToLocalString(new Date('2025-07-12T09:00:00Z')) // '2025-07-12 14:30'
 */
export function formatDateToLocalString(date: Date) {
  if (!date) return "";
  return formatSriLankaTime(date);
}

/**
 * Formats a server date to the Sri Lanka time in the 12-hour or 24-hour style of the PC.
 *
 * @param {string|Date} date - Date from the server.
 * @param {object} [options] - Options of toLocaleTimeString.
 * @returns {string} Time string, such as '02:30 PM'.
 */
export function formatClockTime(date, options = {}) {
  return new Date(date).toLocaleTimeString([], {
    ...options,
    timeZone: "Asia/Colombo",
  });
}
