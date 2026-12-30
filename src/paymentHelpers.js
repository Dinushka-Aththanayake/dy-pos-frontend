// paymentHelpers.js - Rules for collecting debt, and small tools for the debt screens
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getJson, postJson, PosApiError } from "./posApi";
import { fromCents, getDayAfter } from "./billHelpers";

/* Sri Lanka days ---------------------------------------------------- */

// The date boxes give YYYY-MM-DD. Anything else gives null, never a wrong date.
const toIso = (day, time) => {
  const date = new Date(`${day}T${time}+05:30`);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(date.getTime())
    ? date.toISOString()
    : null;
};

export const toDayStartIso = (day) => toIso(day, "00:00:00");
export const toDayEndIso = (day) => toIso(day, "23:59:59.999");

// Date and time of a server date in Sri Lanka, such as 2026-12-30 14:05
export const formatSriLankaTime = (date) =>
  new Date(date)
    .toLocaleString("sv-SE", { timeZone: "Asia/Colombo" })
    .slice(0, 16);

/* The request ------------------------------------------------------- */

// Billing saves every bill on this branch, so payments use it too
const BRANCH_ID = 1;
const OLDEST_PAYMENT_DAY = "2000-01-01";

export const findPaymentDayProblem = (day) => {
  if (!toDayStartIso(day) || day < OLDEST_PAYMENT_DAY) {
    return "Enter a correct payment date.";
  }
  if (day > getDayAfter(0)) return "The payment date cannot be in the future.";
  return "";
};

// bills: null pays the oldest bills first, otherwise [{ billId, cents }].
// The server also accepts money above the debt, so the caller checks the limits.
export const buildPaymentBody = ({
  customerId,
  amountCents,
  method,
  day,
  reference = "",
  notes = "",
  bills = null,
}) => {
  if (bills) {
    // An empty list would make the server pay the oldest bills instead
    const totalCents = bills.reduce((sum, bill) => sum + bill.cents, 0);
    if (
      bills.length === 0 ||
      bills.some((bill) => bill.cents <= 0) ||
      new Set(bills.map((bill) => bill.billId)).size !== bills.length ||
      totalCents !== amountCents
    ) {
      throw new Error("The chosen bills and the amount do not match.");
    }
  }
  const isOlderDay = Boolean(day) && day !== getDayAfter(0);
  return {
    customerId,
    amount: fromCents(amountCents),
    paymentMethod: method,
    branchId: BRANCH_ID,
    // Noon keeps the payment on the chosen day in Sri Lanka and in UTC
    ...(isOlderDay && { paymentDate: toIso(day, "12:00:00") }),
    ...(reference.trim() && { reference: reference.trim() }),
    ...(notes.trim() && { notes: notes.trim() }),
    ...(bills && {
      billAllocations: bills.map(({ billId, cents }) => ({
        billId,
        amount: fromCents(cents),
      })),
    }),
  };
};

/* Saving, and checking after a lost connection ----------------------- */

const SAVE_TIMEOUT_MS = 30000;
const CHECK_TIMEOUT_MS = 10000;
const RECHECK_DELAY_MS = 2000;

export const loadCustomerSummary = (customerId) =>
  getJson(`/customers/summary?customerId=${encodeURIComponent(customerId)}`, {
    signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
  });

const loadPayments = async (customerId) => {
  const payments = await getJson(`/payments/search?customerId=${customerId}`, {
    signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
  });
  if (!Array.isArray(payments)) {
    throw new PosApiError("The server sent no payment list.", 0);
  }
  return payments;
};

// A payment that was sent without a clear answer. It is kept on this computer,
// so closing the window or the app cannot hide that it may be saved.
const pendingKey = (customerId) => `pendingPayment-${customerId}`;

export const readPendingPayment = (customerId) => {
  try {
    return JSON.parse(localStorage.getItem(pendingKey(customerId)));
  } catch {
    return null;
  }
};

export const clearPendingPayment = (customerId) =>
  localStorage.removeItem(pendingKey(customerId));

// Sends the payment once and never sends it again by itself. Throws an error
// with "unknown" set when the payment may be saved without us knowing.
export const recordPayment = async (body) => {
  const known = await loadPayments(body.customerId);
  localStorage.setItem(
    pendingKey(body.customerId),
    JSON.stringify({
      lastPaymentId: Math.max(0, ...known.map((payment) => payment.id)),
      amount: body.amount,
      paymentMethod: body.paymentMethod,
    })
  );
  try {
    const result = await postJson("/payments/record", body, {
      timeoutMs: SAVE_TIMEOUT_MS,
    });
    if (!result?.payment) {
      throw new PosApiError("The server sent no payment.", 0);
    }
    clearPendingPayment(body.customerId);
    return result;
  } catch (error) {
    if (error.status >= 400 && error.status < 500) {
      clearPendingPayment(body.customerId); // the server refused it
    } else {
      error.unknown = true;
    }
    throw error;
  }
};

// Payments of this customer that are newer than the unclear one
export const findNewPayments = async (customerId) => {
  const lastPaymentId = readPendingPayment(customerId)?.lastPaymentId ?? 0;
  const loadNew = async () =>
    (await loadPayments(customerId)).filter(
      (payment) => payment.id > lastPaymentId
    );
  const found = await loadNew();
  if (found.length > 0) return found;
  // The first request may still be running on the server, so look again
  await new Promise((resolve) => setTimeout(resolve, RECHECK_DELAY_MS));
  return loadNew();
};

/* Lists with filters ------------------------------------------------ */

const FILTER_DELAY_MS = 300;

// Joins the filters that are filled in to a path
export const buildPath = (path, params) => {
  const filled = Object.entries(params).filter(
    ([, value]) => value !== "" && value != null && value !== false
  );
  return `${path}?${new URLSearchParams(filled).toString()}`;
};

// Loads a path, waits briefly while the user types and drops late replies.
// A path of null loads nothing.
export const useServerList = (path) => {
  const [state, setState] = useState({ data: null, loading: true, error: "" });
  const [reloadKey, setReloadKey] = useState(0);
  const lastPathRef = useRef(undefined);

  useEffect(() => {
    if (path === null) {
      setState({ data: null, loading: false, error: "" });
      return undefined;
    }
    const typed =
      lastPathRef.current !== undefined && lastPathRef.current !== path;
    lastPathRef.current = path;

    const controller = new AbortController();
    const { signal } = controller;
    setState((current) => ({ ...current, loading: true, error: "" }));
    const timer = setTimeout(
      () =>
        getJson(path, { signal })
          .then((data) => {
            if (!signal.aborted) setState({ data, loading: false, error: "" });
          })
          .catch((err) => {
            if (signal.aborted) return;
            // Do not leave old money figures on screen
            setState({ data: null, loading: false, error: err.message });
          }),
      typed ? FILTER_DELAY_MS : 0
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [path, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);
  return { ...state, reload };
};

// Filters that are also kept in the address, so Back shows the same list
export const useUrlFilters = (defaults) => {
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState(() =>
    Object.fromEntries(
      Object.entries(defaults).map(([key, value]) => [
        key,
        params.get(key) ?? value,
      ])
    )
  );
  const setFilter = (key, value) => {
    const next = { ...filters, [key]: value };
    setFilters(next);
    setParams(
      Object.fromEntries(
        Object.entries(next).filter(([name, text]) => text !== defaults[name])
      ),
      { replace: true }
    );
  };
  return [filters, setFilter];
};
