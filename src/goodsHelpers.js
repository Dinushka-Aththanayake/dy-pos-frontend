// goodsHelpers.js - Rules for goods received from customers instead of money
import { parseMoney, parseWholeNumber } from "./posApi";
import { fromCents, getDayAfter, toCents } from "./billHelpers";
import { toDayStartIso } from "./paymentHelpers";

// There is only one branch, the same one that Billing uses
const BRANCH_ID = 1;
const OLDEST_DAY = "2000-01-01";

export const getUnpaidBills = (customer) =>
  (customer?.unpaidBills ?? []).filter((bill) => toCents(bill.remainingAmount) > 0);

// Changes when the debt or any unpaid bill changes
export const getDebtMark = (customer) =>
  JSON.stringify([
    toCents(customer.outstandingDebt),
    getUnpaidBills(customer)
      .map((bill) => [bill.id, toCents(bill.remainingAmount)])
      .sort((a, b) => a[0] - b[0]),
  ]);

// Reads what was typed in one product row
export const readGoodsRow = (row) => {
  const quantity = parseWholeNumber(row.quantity);
  const unitValue = parseMoney(row.unitValue);
  return {
    ...row,
    quantity,
    unitValue,
    sellPrice: parseMoney(row.sellPrice),
    // Empty is null, not 0
    wholesaleSellPrice: parseMoney(row.wholesaleSellPrice),
    totalCents: (quantity || 0) * toCents(unitValue),
  };
};

export const findGoodsRowProblem = (row) => {
  if (!(row.quantity >= 1)) {
    return `${row.name}: the quantity must be a whole number, 1 or more.`;
  }
  if (!(toCents(row.unitValue) > 0)) {
    return `${row.name}: enter the unit value, more than 0.`;
  }
  if (row.sellPrice == null) return `${row.name}: enter the sell price.`;
  if (row.wholesaleSellPrice === undefined) {
    return `${row.name}: enter a correct wholesale price, or leave it empty.`;
  }
  return "";
};

// An empty day means today
export const findReceivedDayProblem = (day) => {
  if (!day) return "";
  if (!toDayStartIso(day) || day < OLDEST_DAY) return "Enter a correct date.";
  return day > getDayAfter(0) ? "The date cannot be in the future." : "";
};

// bills: null for the oldest bills first, otherwise [{ billId, cents, maxCents }]
export const findChosenBillsProblem = (bills, goodsCents) => {
  if (!bills) return "";
  // An empty list would make the server use the oldest bills instead
  if (bills.length === 0) return "Choose at least one bill.";
  for (const bill of bills) {
    if (bill.cents <= 0) {
      return `Enter the amount for bill ${bill.billId}, or untick it.`;
    }
    if (bill.cents > bill.maxCents) {
      return `The amount for bill ${bill.billId} is more than what is left to pay on it.`;
    }
  }
  const totalCents = bills.reduce((sum, bill) => sum + bill.cents, 0);
  return totalCents > goodsCents
    ? "The amounts of the chosen bills are more than the value of the goods."
    : "";
};

export const buildGoodsBody = ({ customerId, day, notes, rows, bills }) => ({
  customerId,
  branchId: BRANCH_ID,
  // Noon keeps the goods on the chosen day in Sri Lanka and in UTC
  ...(day &&
    day !== getDayAfter(0) && {
      receivedDate: new Date(`${day}T12:00:00+05:30`).toISOString(),
    }),
  ...(notes.trim() && { notes: notes.trim() }),
  items: rows.map((row) => ({
    barCode: row.barCode,
    quantity: row.quantity,
    unitValue: row.unitValue,
    sellPrice: row.sellPrice,
    wholesaleSellPrice: row.wholesaleSellPrice,
  })),
  ...(bills && {
    billAllocations: bills.map(({ billId, cents }) => ({
      billId,
      amount: fromCents(cents),
    })),
  }),
});
