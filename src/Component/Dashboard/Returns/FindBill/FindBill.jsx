/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { useRef, useState } from "react";
import { Dialog } from "@mui/material";
import "../../Customers/Customers.css";
import "../../Billing/Billing.css";
import "../../Billing/Checkout/Checkout.css";
import "../../Debts/PaymentWindow/PaymentWindow.css";
import "./FindBill.css";
import CustomerSelect from "../../CustomerSelect/CustomerSelect";
import { formatMoney, parseWholeNumber } from "../../../../posApi";
import { BILL_STATUS_LABELS, loadBill, toSriLankaDay } from "../../../../billHelpers";
import { buildPath, useServerList } from "../../../../paymentHelpers";

const findBillProblem = (bill) => {
  if (!bill.finalized) {
    return `Bill ${bill.id} is on hold. Only a completed bill can have returns.`;
  }
  if (!bill.items?.length) {
    return `Bill ${bill.id} has no products. Services cannot be returned.`;
  }
  return "";
};

// Finds the bill of a new return, by its number or by its customer.
// onChoose gets the bill number.
function FindBill({ onChoose, onClose }) {
  const [billText, setBillText] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // An answer that comes after closing must not open the return
  const closedRef = useRef(false);
  const bills = useServerList(
    customerId ? buildPath("/bills/search", { customerId, isFinalized: true }) : null
  );
  const usableBills = (Array.isArray(bills.data) ? bills.data : []).filter(
    (bill) => !findBillProblem(bill)
  );

  const handleClose = () => {
    closedRef.current = true;
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const billId = parseWholeNumber(billText);
    if (!(billId >= 1)) {
      setError("Enter a correct bill number.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const problem = findBillProblem(await loadBill(billId));
      if (closedRef.current) return;
      if (problem) setError(problem);
      else onChoose(billId);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const renderBills = () => {
    if (bills.error) {
      return (
        <div className="checkout-message" role="alert">
          {bills.error}
          <button
            type="button"
            className="billing-btn billing-btn--secondary billing-btn--sm"
            onClick={bills.reload}
          >
            Try again
          </button>
        </div>
      );
    }
    if (bills.loading || !bills.data) {
      return <div className="checkout-message">Loading bills...</div>;
    }
    if (usableBills.length === 0) {
      return (
        <p className="checkout-note">
          This customer has no completed bills with products.
        </p>
      );
    }
    return (
      <div className="payment-bills">
        <table>
          <thead>
            <tr>
              <th>Bill</th>
              <th>Date</th>
              <th>Items</th>
              <th className="is-num">Total</th>
              <th>Status</th>
              <th aria-label="Choose" />
            </tr>
          </thead>
          <tbody>
            {usableBills.map((bill) => (
              <tr key={bill.id}>
                <td>{bill.id}</td>
                <td>{toSriLankaDay(bill.finalized)}</td>
                <td>
                  {bill.items
                    .map((item) => `${item.inventory?.product?.name} x ${item.quantity}`)
                    .join(", ")}
                </td>
                <td className="is-num">{formatMoney(bill.totalAmount)}</td>
                <td>{BILL_STATUS_LABELS[bill.paymentStatus] || bill.paymentStatus}</td>
                <td>
                  <button
                    type="button"
                    className="billing-btn billing-btn--primary billing-btn--sm"
                    aria-label={`Choose bill ${bill.id}`}
                    disabled={busy}
                    onClick={() => onChoose(bill.id)}
                  >
                    Choose
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <Dialog
      open
      fullWidth
      maxWidth="md"
      aria-labelledby="find-bill-title"
      onClose={handleClose}
    >
      <form className="billing checkout" onSubmit={handleSubmit} noValidate>
        <h2 className="checkout-title" id="find-bill-title">
          New return - choose the bill
        </h2>
        <div className="billing-field">
          <label className="billing-label" htmlFor="find-bill-number">
            Bill number
          </label>
          <div className="find-bill-number">
            <input
              id="find-bill-number"
              type="text"
              inputMode="numeric"
              className="billing-input"
              autoFocus
              value={billText}
              onChange={(e) => {
                setBillText(e.target.value);
                setError("");
              }}
            />
            <button
              type="submit"
              className="billing-btn billing-btn--primary"
              disabled={busy}
            >
              {busy ? "Opening..." : "Open bill"}
            </button>
          </div>
        </div>
        {error && (
          <p className="checkout-error" role="alert">
            {error}
          </p>
        )}
        <div className="billing-field">
          <label className="billing-label" htmlFor="find-bill-customer">
            Or find it by customer
          </label>
          <div className="customers find-bill-customer">
            <CustomerSelect
              id="find-bill-customer"
              value={customerId}
              placeholder="Type a name or telephone"
              onChange={(id) => setCustomerId(id)}
            />
          </div>
        </div>
        {customerId && renderBills()}
        <div className="checkout-actions">
          <button
            type="button"
            className="billing-btn billing-btn--secondary"
            onClick={handleClose}
          >
            Close
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default FindBill;
