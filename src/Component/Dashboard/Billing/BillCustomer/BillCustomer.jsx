/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { useEffect, useState } from "react";
import { formatMoney, getJson } from "../../../../posApi";

// Debt, available credit and savings of the customer on the bill.
// A problem here is only shown; it must not stop the bill.
// Without onChange the customer of this bill cannot be changed.
function BillCustomer({ customer, onChange }) {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setSummary(null);
    setError("");
    getJson(`/customers/summary?customerId=${customer.id}`, {
      signal: controller.signal,
    })
      .then(setSummary)
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, [customer.id]);

  const show = (value) => (summary ? value : "...");

  return (
    <div className="billing-account" role="group" aria-label="Customer account">
      <strong className="billing-account-name">{customer.name}</strong>
      {error ? (
        <span className="billing-account-error">{error}</span>
      ) : (
        <dl className="billing-account-facts">
          <div>
            <dt>Debt</dt>
            <dd>{show(formatMoney(summary?.outstandingDebt))}</dd>
          </div>
          <div>
            <dt>Available credit</dt>
            <dd>
              {show(
                summary?.creditLimit === null
                  ? "No limit"
                  : formatMoney(summary?.availableCredit)
              )}
            </dd>
          </div>
          <div>
            <dt>Savings</dt>
            <dd>{show(formatMoney(summary?.creditBalance))}</dd>
          </div>
        </dl>
      )}
      {onChange && (
        <div className="billing-account-actions">
          <button
            type="button"
            className="billing-btn billing-btn--secondary billing-btn--sm"
            onClick={onChange}
          >
            Change
          </button>
        </div>
      )}
    </div>
  );
}

export default BillCustomer;
