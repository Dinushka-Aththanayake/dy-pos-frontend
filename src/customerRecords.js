// customerRecords.js - Names and details of the records in a customer's history
import { formatMoney } from "./posApi";
import { BILL_STATUS_LABELS, PAYMENT_METHODS } from "./billHelpers";

export const RECORD_LABELS = {
  BILL: "Bill",
  PAYMENT: "Payment",
  CREDIT_APPLICATION: "Savings used",
  GOODS_RECEIVED: "Goods received",
  RETURN: "Return",
  WRITE_OFF: "Write-off",
};

// A type the backend adds later still gets a readable name: "Opening debt"
export const getRecordLabel = (type) => {
  if (RECORD_LABELS[type]) return RECORD_LABELS[type];
  const words = String(type ?? "").replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// The bills a payment, return or other record belongs to
export const getRecordBillIds = ({ details }) => {
  const ids = details?.allocations
    ? details.allocations.map((allocation) => allocation.billId)
    : [details?.billId];
  return [...new Set(ids.filter(Boolean))];
};

export const getRecordText = ({ type, details }) => {
  if (!details) return "-";
  const parts = [];
  if (type === "BILL") {
    parts.push(BILL_STATUS_LABELS[details.paymentStatus] || details.paymentStatus);
    if (details.remainingAmount > 0) {
      parts.push(`${formatMoney(details.remainingAmount)} remaining`);
    }
  }
  if (type === "PAYMENT") {
    parts.push(PAYMENT_METHODS[details.paymentMethod] || details.paymentMethod);
  }
  if (type === "GOODS_RECEIVED") {
    parts.push(
      (details.items ?? [])
        .map((item) => `${item.productName} x ${item.quantity}`)
        .join(", ")
    );
  }
  if (details.unallocatedCreditAmount > 0) {
    parts.push(`${formatMoney(details.unallocatedCreditAmount)} added to savings`);
  }
  if (type === "RETURN") {
    if (details.appliedToBillDebt > 0) {
      parts.push(`${formatMoney(details.appliedToBillDebt)} taken off the debt`);
    }
    if (details.creditAdded > 0) {
      parts.push(`${formatMoney(details.creditAdded)} added to savings`);
    }
    if (details.cashRefunded > 0) {
      parts.push(`${formatMoney(details.cashRefunded)} refunded in cash`);
    }
  }
  parts.push(details.reason, details.notes);
  return parts.filter(Boolean).join(" - ") || "-";
};
