import { useState } from "react";
import { useNavigate } from "react-router-dom";
import "../Customers/Customers.css";
import "./Debts.css";
import PaymentWindow from "./PaymentWindow/PaymentWindow";
import CustomerWriteOff from "./WriteOffWindow/CustomerWriteOff";
import { formatMoney, isAdmin, parseMoney } from "../../../posApi";
import { buildPath, useServerList, useUrlFilters } from "../../../paymentHelpers";

const NO_FILTERS = { search: "", min: "", max: "", overdue: "" };

const findFilterProblem = (min, max) => {
  if (min === undefined || max === undefined) {
    return "Enter the minimum and maximum debt as numbers, such as 5000 or 5000.50.";
  }
  if (min !== null && max !== null && min > max) {
    return "The minimum debt is more than the maximum debt.";
  }
  return "";
};

// Customers who owe money. The totals come from the server.
function Debts() {
  const navigate = useNavigate();
  const [filters, setFilter] = useUrlFilters(NO_FILTERS);
  const [payingId, setPayingId] = useState(null);
  // The customer whose bill is written off
  const [writingOff, setWritingOff] = useState(null);
  const admin = isAdmin();

  const minDebt = parseMoney(filters.min);
  const maxDebt = parseMoney(filters.max);
  const problem = findFilterProblem(minDebt, maxDebt);
  const { data, loading, error, reload } = useServerList(
    problem
      ? null
      : buildPath("/customers/debts", {
          search: filters.search.trim(),
          minDebt,
          maxDebt,
          overdueOnly: filters.overdue,
        })
  );
  const customers = data?.customers ?? [];
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <div className="customers debts">
      <div className="customers-header">
        <h2 className="customers-title">Customer Debts</h2>
      </div>

      <div className="customers-filters">
        <label className="debts-filter debts-filter--search">
          Search
          <input
            type="text"
            className="customers-input"
            placeholder="Name or Telephone..."
            value={filters.search}
            onChange={(e) => setFilter("search", e.target.value)}
          />
        </label>
        <label className="debts-filter">
          Minimum debt
          <input
            type="text"
            inputMode="decimal"
            className="customers-input debts-amount"
            value={filters.min}
            onChange={(e) => setFilter("min", e.target.value)}
          />
        </label>
        <label className="debts-filter">
          Maximum debt
          <input
            type="text"
            inputMode="decimal"
            className="customers-input debts-amount"
            value={filters.max}
            onChange={(e) => setFilter("max", e.target.value)}
          />
        </label>
        <label className="debts-check">
          <input
            type="checkbox"
            checked={filters.overdue === "true"}
            onChange={(e) => setFilter("overdue", e.target.checked ? "true" : "")}
          />
          Overdue only
        </label>
      </div>

      {problem ? (
        <div className="customers-message customers-message--error" role="alert">
          {problem}
        </div>
      ) : error ? (
        <div className="customers-message customers-message--error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="customers-btn customers-btn--secondary"
            onClick={reload}
          >
            Try again
          </button>
        </div>
      ) : !data ? (
        <div className="customers-message">Loading debts...</div>
      ) : (
        <>
          <section className="customers-panel" aria-label="Totals of this list">
            <dl className="customers-facts customers-facts--money">
              <div>
                <dt>Total Debt</dt>
                <dd>{formatMoney(data.totalOutstandingDebt)}</dd>
              </div>
              <div>
                <dt>Overdue Debt</dt>
                <dd className={data.totalOverdueDebt > 0 ? "is-overdue" : undefined}>
                  {formatMoney(data.totalOverdueDebt)}
                </dd>
              </div>
              <div>
                <dt>Customers</dt>
                <dd>{data.customerCount}</dd>
              </div>
            </dl>
          </section>
          {customers.length === 0 ? (
            <div className="customers-message">
              {hasFilters
                ? "No customers match these filters."
                : "No customer owes money."}
            </div>
          ) : (
            <div className="customers-table-scroll" aria-busy={loading}>
              <table className="customers-table customers-table--bills">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Telephone</th>
                    <th className="is-num">Debt</th>
                    <th className="is-num">Overdue</th>
                    <th className="is-num">Unpaid Bills</th>
                    <th className="debts-actions">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id}>
                      <td className="is-name">
                        {customer.name}
                        {!customer.isActive && (
                          <span className="customers-tag">Inactive</span>
                        )}
                      </td>
                      <td>{customer.telephone}</td>
                      <td className="is-num is-name">
                        {formatMoney(customer.outstandingDebt)}
                      </td>
                      <td
                        className={
                          customer.overdueDebt > 0 ? "is-num is-overdue" : "is-num"
                        }
                      >
                        {formatMoney(customer.overdueDebt)}
                      </td>
                      <td className="is-num">{customer.unpaidBillCount}</td>
                      <td className="debts-actions">
                        <div className="customers-row-actions">
                          <button
                            type="button"
                            className="customers-btn customers-btn--secondary customers-btn--sm"
                            aria-label={`View ${customer.name}`}
                            onClick={() =>
                              navigate(`/customers/${customer.id}`, {
                                state: { showBack: true },
                              })
                            }
                          >
                            View
                          </button>
                          <button
                            type="button"
                            className="customers-btn customers-btn--primary customers-btn--sm"
                            aria-label={`Take payment from ${customer.name}`}
                            onClick={() => setPayingId(customer.id)}
                          >
                            Take payment
                          </button>
                          {admin && (
                            <button
                              type="button"
                              className="customers-btn customers-btn--danger customers-btn--sm"
                              aria-label={`Write off a bill of ${customer.name}`}
                              onClick={() => setWritingOff(customer)}
                            >
                              Write off
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {writingOff && (
        <CustomerWriteOff
          customer={writingOff}
          onClose={(changed) => {
            setWritingOff(null);
            if (changed) reload();
          }}
        />
      )}
      {payingId && (
        <PaymentWindow
          customerId={payingId}
          onClose={(changed) => {
            setPayingId(null);
            if (changed) reload();
          }}
        />
      )}
    </div>
  );
}

export default Debts;
