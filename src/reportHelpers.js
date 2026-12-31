// reportHelpers.js - Loads the monthly report. Every figure comes from the
// server, except the net profit after payouts: the server's report has no payouts.
import { useCallback, useEffect, useState } from "react";
import { getJson } from "./posApi";
import { fromCents, toCents } from "./billHelpers";
import { buildPath } from "./paymentHelpers";

export const FIRST_YEAR = 2020;
// The server reads all older bills for every month, so only a few at a time
const MONTHS_AT_ONCE = 3;

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const METHOD_COLUMNS = [
  ["CASH", "Cash"],
  ["CHEQUE", "Cheque"],
  ["CARD", "Card"],
  ["BANK_TRANSFER", "Bank transfer"],
  ["OTHER", "Other"],
];

// Report months are UTC months
export const getCurrentMonth = () => {
  const now = new Date();
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
};

export const formatAmount = (value) =>
  Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

// Highest profit first
export const sortByProfit = (rows, profitKey) =>
  [...rows].sort((a, b) => b[profitKey] - a[profitKey]);

const INCOME_KEYS = ["totalSales", "netSales"];
const LOSS_KEYS = [
  "outstandingCustomerDebts",
  "outstandingDebt",
  "writtenOffDebtAmount",
  "totalRealizedLoss",
  "losses",
  "writeOffLoss",
  "payouts",
];
const PROFIT_KEYS = ["netRealizedProfit", "netProfit", "netProfitAfterPayouts"];

// Colour class: income blue, debt and losses red, net profit green. Leave out
// value for a column title.
export const getToneClass = (key, value) => {
  if (INCOME_KEYS.includes(key)) return "is-income";
  if (LOSS_KEYS.includes(key)) return value === 0 ? "" : "is-loss";
  if (PROFIT_KEYS.includes(key)) return value < 0 ? "is-loss" : "is-profit";
  return "";
};

// Adds monthly amounts for the year total, in whole cents
export const sumAmounts = (values) =>
  fromCents(values.reduce((sum, value) => sum + toCents(value), 0));

/* Payment methods --------------------------------------------------- */

// Groups the payments of the report's period by method. The result is only
// usable when it adds up to the money received in the report.
const splitPayments = (payments, grossMoneyReceived) => {
  const cents = Object.fromEntries(METHOD_COLUMNS.map(([method]) => [method, 0]));
  payments.forEach((payment) => {
    const method = payment.paymentMethod in cents ? payment.paymentMethod : "OTHER";
    cents[method] += toCents(payment.amount);
  });
  const totalCents = Object.values(cents).reduce((sum, value) => sum + value, 0);
  const reportCents = toCents(grossMoneyReceived);
  if (totalCents !== reportCents) {
    return {
      amounts: null,
      problem:
        `the payments add up to Rs. ${formatAmount(fromCents(totalCents))}, but ` +
        `the report says Rs. ${formatAmount(grossMoneyReceived)} (difference ` +
        `Rs. ${formatAmount(fromCents(totalCents - reportCents))})`,
    };
  }
  return {
    amounts: Object.fromEntries(
      Object.entries(cents).map(([method, value]) => [method, fromCents(value)])
    ),
    problem: "",
  };
};

// Payments and payouts of exactly the report's period
const buildPeriodPath = (path, period) =>
  buildPath(path, {
    afterDate: period.monthStart,
    // beforeDate is inclusive, so stop just before the next month
    beforeDate: new Date(
      new Date(period.nextMonthStart).getTime() - 1
    ).toISOString(),
  });

const loadSplit = async ({ period, summary }, signal) => {
  try {
    const payments = await getJson(buildPeriodPath("/payments/search", period), {
      signal,
    });
    if (!Array.isArray(payments)) throw new Error("The server sent no payment list.");
    return splitPayments(payments, summary.grossMoneyReceived);
  } catch (error) {
    if (signal.aborted) throw error;
    return { amounts: null, problem: `the payments were not loaded. ${error.message}` };
  }
};

/* Payouts ----------------------------------------------------------- */

// Every payout is a loss
const loadPayouts = async ({ period, summary }, signal) => {
  try {
    const list = await getJson(buildPeriodPath("/payouts/search", period), {
      signal,
    });
    if (!Array.isArray(list)) throw new Error("The server sent no payout list.");
    const payouts = sumAmounts(list.map((payout) => payout.amount));
    return {
      amounts: {
        payouts,
        netProfitAfterPayouts: sumAmounts([summary.netRealizedProfit, -payouts]),
      },
      problem: "",
    };
  } catch (error) {
    if (signal.aborted) throw error;
    return { amounts: null, problem: `the payouts were not loaded. ${error.message}` };
  }
};

/* Months ------------------------------------------------------------ */

// split and payouts are null when a filter is used, because payments and payouts
// have no such filter
export const loadMonth = async (year, month, { saleType, customerId }, signal) => {
  const report = await getJson(
    buildPath("/reports/monthly", { year, month, saleType, customerId }),
    { signal }
  );
  if (!report?.summary || !report.period) {
    throw new Error("The server sent no report.");
  }
  if (saleType || customerId) return { report, split: null, payouts: null };
  const [split, payouts] = await Promise.all([
    loadSplit(report, signal),
    loadPayouts(report, signal),
  ]);
  return { report, split, payouts };
};

const NO_FILTERS = {};

// All months of a year up to now: { 1: { loading, error, report, split, payouts } }
export const useYearReport = (year) => {
  const [state, setState] = useState({ year, months: {} });
  const [reloadKey, setReloadKey] = useState(0);
  // Changes for every retry, so the same month can be tried again
  const [retry, setRetry] = useState(null);

  const setMonth = useCallback(
    (month, value) =>
      setState((current) =>
        current.year === year
          ? { ...current, months: { ...current.months, [month]: value } }
          : current
      ),
    [year]
  );

  const load = useCallback(
    async (month, signal) => {
      setMonth(month, { loading: true });
      try {
        const loaded = await loadMonth(year, month, NO_FILTERS, signal);
        if (!signal.aborted) setMonth(month, loaded);
      } catch (error) {
        if (!signal.aborted) setMonth(month, { error: error.message });
      }
    },
    [year, setMonth]
  );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const current = getCurrentMonth();
    const lastMonth = year === current.year ? current.month : MONTH_NAMES.length;
    // The newest month first, because it is read the most
    const waiting = Array.from({ length: lastMonth }, (_, index) => lastMonth - index);
    setState({
      year,
      months: Object.fromEntries(waiting.map((month) => [month, { loading: true }])),
    });
    const work = async () => {
      while (waiting.length > 0 && !signal.aborted) {
        await load(waiting.shift(), signal);
      }
    };
    for (let i = 0; i < MONTHS_AT_ONCE; i++) work();
    return () => controller.abort();
  }, [year, reloadKey, load]);

  useEffect(() => {
    if (retry?.year !== year) return undefined;
    const controller = new AbortController();
    load(retry.month, controller.signal);
    return () => controller.abort();
  }, [retry, year, load]);

  return {
    months: state.year === year ? state.months : {},
    reload: () => {
      setRetry(null);
      setReloadKey((key) => key + 1);
    },
    retryMonth: (month) => setRetry({ year, month }),
  };
};

// One month with filters: { loading, error, report, split, payouts }
export const useMonthReport = (year, month, saleType, customerId) => {
  const [state, setState] = useState({ loading: true });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // Do not leave the figures of another filter on screen
    setState({ loading: true });
    loadMonth(year, month, { saleType, customerId }, signal)
      .then((loaded) => {
        if (!signal.aborted) setState(loaded);
      })
      .catch((error) => {
        if (!signal.aborted) setState({ error: error.message });
      });
    return () => controller.abort();
  }, [year, month, saleType, customerId, reloadKey]);

  return { ...state, reload: () => setReloadKey((key) => key + 1) };
};

// True when the server's months start at 5:30 am in Sri Lanka
export const startsAtUtcMidnight = (period) =>
  Boolean(period?.monthStart?.includes("T00:00:00"));
