/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { useState } from "react";
import { formatMoney } from "../../../../posApi";

// Shown when the server says the bill goes over the customer's credit limit.
// The admin login stays in this component only and is cleared after every try.
function CreditApproval({ details, admin, busy, error, onApprove, onBack }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (busy) return;
    if (admin) {
      onApprove();
      return;
    }
    const login = { adminUsername: username.trim(), adminPassword: password };
    setUsername("");
    setPassword("");
    onApprove(login);
  };

  const canApprove = admin || Boolean(username.trim() && password);

  return (
    <form
      className="billing checkout"
      onSubmit={handleSubmit}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.repeat) e.preventDefault();
      }}
      noValidate
      autoComplete="off"
    >
      <h2 className="checkout-title" id="checkout-title">
        Credit limit exceeded
      </h2>
      <div className="checkout-row">
        <span>Credit limit</span>
        <strong>{formatMoney(details.creditLimit)}</strong>
      </div>
      <div className="checkout-row">
        <span>Current debt</span>
        <strong>{formatMoney(details.currentOutstandingDebt)}</strong>
      </div>
      <div className="checkout-row">
        <span>Debt after this bill</span>
        <strong>{formatMoney(details.projectedDebt)}</strong>
      </div>
      <div className="checkout-row checkout-row--unpaid">
        <span>Over the limit by</span>
        <strong>{formatMoney(details.exceededBy)}</strong>
      </div>

      {admin ? (
        <p className="checkout-note">
          Do you approve this bill over the credit limit?
        </p>
      ) : (
        <>
          <p className="checkout-note">
            An admin must enter their login to approve this bill.
          </p>
          <div className="checkout-pair">
            <div className="billing-field">
              <label className="billing-label" htmlFor="approval-username">
                Admin username
              </label>
              <input
                id="approval-username"
                type="text"
                className="billing-input"
                autoComplete="off"
                autoFocus
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={busy}
              />
            </div>
            <div className="billing-field">
              <label className="billing-label" htmlFor="approval-password">
                Admin password
              </label>
              <input
                id="approval-password"
                type="password"
                className="billing-input"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
              />
            </div>
          </div>
        </>
      )}

      {error && (
        <p className="checkout-error" role="alert">
          {error}
        </p>
      )}

      <div className="checkout-actions">
        <button
          type="button"
          className="billing-btn billing-btn--secondary"
          // A held Enter key must not approve by accident
          autoFocus={admin}
          onClick={onBack}
          disabled={busy}
        >
          Back
        </button>
        <button
          type="submit"
          className="billing-btn billing-btn--primary"
          disabled={busy || !canApprove}
        >
          {busy ? "Saving..." : "Approve"}
        </button>
      </div>
    </form>
  );
}

export default CreditApproval;
