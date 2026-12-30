/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { useState } from "react";
import { Dialog } from "@mui/material";
import "../../Billing/Billing.css";
import "../../Billing/Checkout/Checkout.css";
import "../PaymentWindow/PaymentWindow.css";
import WriteOffWindow from "./WriteOffWindow";
import { formatMoney } from "../../../../posApi";
import { BILL_STATUS_LABELS, toSriLankaDay } from "../../../../billHelpers";
import { buildPath, useServerList } from "../../../../paymentHelpers";

// Chooses which unpaid or part paid bill of a customer to write off. Only for
// admins. onClose gets true when the page behind must load again.
function CustomerWriteOff({ customer, onClose }) {
  const [billId, setBillId] = useState(null);
  const { data, loading, error, reload } = useServerList(
    buildPath("/bills/outstanding", { customerId: customer.id })
  );
  const bills = data?.bills ?? [];

  if (billId) {
    return (
      <WriteOffWindow
        billId={billId}
        onClose={(changed) => {
          if (changed) onClose(true);
          else setBillId(null);
        }}
      />
    );
  }

  const renderBills = () => {
    if (error) {
      return (
        <div className="checkout-message" role="alert">
          {error}
          <button
            type="button"
            className="billing-btn billing-btn--secondary billing-btn--sm"
            onClick={reload}
          >
            Try again
          </button>
        </div>
      );
    }
    if (loading || !data) {
      return <div className="checkout-message">Loading bills...</div>;
    }
    if (bills.length === 0) {
      return <p className="checkout-note">This customer has no unpaid bills.</p>;
    }
    return (
      <div className="payment-bills">
        <table>
          <thead>
            <tr>
              <th>Bill</th>
              <th>Date</th>
              <th className="is-num">Total</th>
              <th className="is-num">Remaining</th>
              <th>Status</th>
              <th aria-label="Choose" />
            </tr>
          </thead>
          <tbody>
            {bills.map((bill) => (
              <tr key={bill.id}>
                <td>{bill.id}</td>
                <td>{toSriLankaDay(bill.finalized)}</td>
                <td className="is-num">{formatMoney(bill.totalAmount)}</td>
                <td className="is-num">
                  <strong>{formatMoney(bill.remainingAmount)}</strong>
                </td>
                <td>{BILL_STATUS_LABELS[bill.paymentStatus] || bill.paymentStatus}</td>
                <td>
                  <button
                    type="button"
                    className="billing-btn billing-btn--primary billing-btn--sm"
                    aria-label={`Choose bill ${bill.id}`}
                    onClick={() => setBillId(bill.id)}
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
      maxWidth="sm"
      aria-labelledby="customer-write-off-title"
      onClose={() => onClose(false)}
    >
      <div className="billing checkout">
        <h2 className="checkout-title" id="customer-write-off-title">
          Write off - {customer.name}
        </h2>
        <p className="checkout-note">Choose the bill to write off.</p>
        {renderBills()}
        <div className="checkout-actions">
          <button
            type="button"
            className="billing-btn billing-btn--secondary"
            onClick={() => onClose(false)}
          >
            Close
          </button>
        </div>
      </div>
    </Dialog>
  );
}

export default CustomerWriteOff;
