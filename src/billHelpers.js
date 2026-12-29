// billHelpers.js - Money, price, date and finalize rules shared by the bill screens
import { PosApiError, getJson, postJson } from "./posApi";

export const PAYMENT_METHODS = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank transfer",
  CARD: "Card",
  CHEQUE: "Cheque",
  OTHER: "Other",
};

export const BILL_STATUS_LABELS = {
  DRAFT: "On hold",
  UNPAID: "Unpaid",
  PARTIALLY_PAID: "Part paid",
  PAID: "Paid",
  WRITTEN_OFF: "Written off",
};

/* Money ------------------------------------------------------------- */

// Sums are made in whole cents, so 0.1 + 0.2 stays 0.30.
// toPrecision removes tiny errors such as 1.005 * 100 = 100.49999999999999
export const toCents = (value) => {
  const cents = Math.round(Number((Number(value || 0) * 100).toPrecision(15)));
  return Number.isFinite(cents) ? cents : 0;
};

export const fromCents = (cents) => cents / 100;

const lineCents = (unitCents, quantity) =>
  Math.round(unitCents * (Number(quantity) || 0));

// One row of the billing table: (price - discount) x quantity
export const getRowCents = (row) =>
  lineCents(toCents(row.price) - toCents(row.discount), row.quantity);

// Total of a bill from /bills/search. The server fills totalAmount only when
// the bill is completed, so a bill on hold is added up here.
export const getBillCents = (bill) => {
  if (bill.finalized) return toCents(bill.totalAmount);
  const items = (bill.items ?? []).reduce(
    (sum, item) => sum + lineCents(toCents(item.unitPrice), item.quantity),
    0
  );
  const jobs = (bill.jobCard?.jobs ?? []).reduce(
    (sum, job) => sum + toCents(job.charge),
    0
  );
  return items + jobs - toCents(bill.discount);
};

// Wholesale falls back to the retail price only when it is empty; 0 is a price
export const getStockPrice = (stock, saleType) =>
  Number(
    saleType === "WHOLESALE"
      ? stock.wholesaleSellPrice ?? stock.sellPrice
      : stock.sellPrice
  );

/* Due dates --------------------------------------------------------- */

const SRI_LANKA_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// The Sri Lanka day (YYYY-MM-DD) of a server date
export const toSriLankaDay = (date) =>
  new Date(new Date(date).getTime() + SRI_LANKA_OFFSET_MS)
    .toISOString()
    .slice(0, 10);

export const getDayAfter = (days) => toSriLankaDay(Date.now() + days * DAY_MS);

// End of the day in Sri Lanka, so a bill is not overdue on its due date
export const toDueDateIso = (day) =>
  new Date(`${day}T23:59:59+05:30`).toISOString();

/* Finalize ---------------------------------------------------------- */

// For bills with a customer. The payment is always sent, because the server
// records a bill as fully paid when it is missing.
export const buildFinalizeBody = ({
  billId,
  billCents,
  savingsCents = 0,
  keptCents,
  method,
  reference = "",
  dueDay,
}) => {
  const unpaidCents = billCents - savingsCents - keptCents;
  const trimmedReference = reference.trim();
  return {
    id: billId,
    paidAmount: fromCents(keptCents),
    ...(keptCents > 0 && { paymentMethod: method }),
    ...(keptCents > 0 &&
      trimmedReference && { paymentReference: trimmedReference }),
    ...(savingsCents > 0 && { customerCreditAmount: fromCents(savingsCents) }),
    ...(unpaidCents > 0 && { isCredit: true, dueDate: toDueDateIso(dueDay) }),
  };
};

const FINALIZE_TIMEOUT_MS = 30000;
const CHECK_TIMEOUT_MS = 10000;
const RECHECK_DELAY_MS = 2000;

export const loadBill = async (billId) => {
  const bills = await getJson(`/bills/search?id=${billId}`, {
    signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
  });
  const bill = Array.isArray(bills)
    ? bills.find((found) => found.id === Number(billId))
    : null;
  if (!bill) throw new PosApiError(`Bill ${billId} was not found.`, 404);
  return bill;
};

// Asks the server if a bill was completed after the connection failed.
// Returns the completed bill, or null when it is still open.
// Throws an error with "unknown" set when the server cannot tell us.
export const checkFinalized = async (billId) => {
  try {
    const bill = await loadBill(billId);
    if (bill.finalized) return bill;
    // The first request may still be running on the server, so look again
    await new Promise((resolve) => setTimeout(resolve, RECHECK_DELAY_MS));
    const again = await loadBill(billId);
    return again.finalized ? again : null;
  } catch {
    const error = new PosApiError(
      "The connection failed, so it is not known if this bill was completed. " +
        "The next try will check the bill first.",
      0
    );
    error.unknown = true;
    throw error;
  }
};

// Sends finalize once. It is never sent again without the user asking.
export const finalizeBill = async (body) => {
  try {
    const finalized = await postJson("/bills/finalize", body, {
      timeoutMs: FINALIZE_TIMEOUT_MS,
    });
    if (!finalized) throw new PosApiError("The server sent no bill.", 0);
    return finalized;
  } catch (error) {
    const mayBeSaved =
      error.status === 0 ||
      error.status >= 500 ||
      /already finalized/i.test(error.message);
    if (!mayBeSaved) throw error;
    const bill = await checkFinalized(body.id);
    if (bill) return bill;
    throw new PosApiError(
      `The bill was not completed. ${error.message}`,
      error.status
    );
  }
};

export const isCreditLimitError = (error) =>
  error?.data?.error === "CREDIT_LIMIT_EXCEEDED";
