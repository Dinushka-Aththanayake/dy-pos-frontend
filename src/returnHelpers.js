// returnHelpers.js - Rules for customer returns
import { parseWholeNumber } from "./posApi";
import { fromCents, loadBill, toCents } from "./billHelpers";
import { loadCheckedList } from "./safeSave";

export const loadReturns = (billId) =>
  loadCheckedList(`/returns/search?billId=${encodeURIComponent(billId)}`);

export const loadBillWithReturns = async (billId) => {
  const [bill, returns] = await Promise.all([loadBill(billId), loadReturns(billId)]);
  return { bill, returns };
};

// Every product of the bill with the quantity that can still be returned
export const getReturnRows = ({ bill, returns }) => {
  const returned = {};
  returns.forEach((record) =>
    (record.items ?? []).forEach((item) => {
      returned[item.itemId] = (returned[item.itemId] ?? 0) + Number(item.quantity);
    })
  );
  return (bill.items ?? []).map((item) => {
    const sold = Number(item.quantity);
    const returnedBefore = returned[item.id] ?? 0;
    return {
      itemId: item.id,
      name: item.inventory?.product?.name ?? `Item ${item.id}`,
      barCode: item.inventory?.product?.barCode,
      unitPrice: Number(item.unitPrice),
      sold,
      returnedBefore,
      returnable: Math.max(0, sold - returnedBefore),
    };
  });
};

// Changes when the money or the returned quantities of the bill change
export const getReturnMark = (data) =>
  JSON.stringify([
    toCents(data.bill.remainingAmount),
    toCents(data.bill.returnedAmount),
    toCents(data.bill.writtenOffAmount),
    getReturnRows(data).map((row) => [row.itemId, row.returnable]),
  ]);

// The part of the price that is left after the bill discount
const getPriceShare = (bill) => {
  const items = (bill.items ?? []).reduce(
    (sum, item) => sum + Number(item.quantity) * Number(item.unitPrice),
    0
  );
  const jobs = (bill.jobCard?.jobs ?? []).reduce(
    (sum, job) => sum + Number(job.charge),
    0
  );
  const gross = items + jobs;
  if (gross <= 0) return 1;
  return 1 - Math.min(1, Math.max(0, Number(bill.discount || 0) / gross));
};

// What the backend still allows to be returned on this bill, in money.
// It is never more than what was paid plus what is still unpaid.
const getReturnLimitCents = (bill) =>
  Math.max(
    0,
    toCents(bill.totalAmount) -
      toCents(bill.returnedAmount) -
      toCents(bill.writtenOffAmount)
  );

// quantities: what staff typed, by item id. The value of a return is the price
// on the bill, less its share of the bill discount. Staff cannot change it.
export const readReturnLines = (data, quantities) => {
  const { bill } = data;
  const share = getPriceShare(bill);
  const lines = getReturnRows(data).map((row) => {
    const quantityText = quantities[row.itemId] ?? "";
    const quantity = parseWholeNumber(quantityText);
    return {
      ...row,
      quantityText,
      quantity,
      chosen: quantity !== null && quantity !== 0,
      valueCents: toCents((quantity || 0) * row.unitPrice * share),
    };
  });

  const limitCents = getReturnLimitCents(bill);
  const totalCents = lines.reduce((sum, line) => sum + line.valueCents, 0);
  const soldCount = lines.reduce((sum, line) => sum + line.sold, 0);
  const isLastReturn =
    !bill.jobCard?.jobs?.length &&
    lines.every((line) => (line.quantity || 0) === line.returnable);
  let changeCents = limitCents - totalCents;
  // Sharing a discount leaves a few cents over. The last return takes them, so
  // all returns together are exactly the bill total.
  const isRounding = isLastReturn && changeCents <= soldCount;
  if (changeCents > 0 && !isRounding) changeCents = 0;
  // From the last item up, because no item can be less than 0
  for (const line of [...lines].reverse()) {
    if (!line.chosen || changeCents === 0) continue;
    const valueCents = Math.max(0, line.valueCents + changeCents);
    changeCents -= valueCents - line.valueCents;
    line.valueCents = valueCents;
  }
  return lines;
};

export const buildReturnBody = ({ billId, reason, lines }) => ({
  billId,
  reason: reason.trim(),
  // Money above the debt is always given back
  refundMethod: "CASH_REFUND",
  items: lines.map((line) => ({
    itemId: line.itemId,
    quantity: line.quantity,
    // Returned items always go back to stock
    restock: true,
    // The same amount that staff saw on the screen
    refundAmount: fromCents(line.valueCents),
  })),
});
