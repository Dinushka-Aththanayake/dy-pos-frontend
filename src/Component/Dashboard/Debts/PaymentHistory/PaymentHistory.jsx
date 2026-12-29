import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Autocomplete, createFilterOptions } from "@mui/material";
import "../../Customers/Customers.css";
import "../Debts.css";
import LoadError from "../../LoadError/LoadError";
import { formatMoney } from "../../../../posApi";
import { PAYMENT_METHODS, getDayAfter } from "../../../../billHelpers";
import {
  buildPath,
  formatSriLankaTime,
  toDayEndIso,
  toDayStartIso,
  useServerList,
  useUrlFilters,
} from "../../../../paymentHelpers";

const DEFAULT_DAYS = 30;
const MAX_MATCHES = 50;

const filterCustomers = createFilterOptions({ limit: MAX_MATCHES });
const getCustomerLabel = (customer) => `${customer.name} - ${customer.telephone}`;

// All payments, also the money paid at checkout. No total is shown, because
// savings used and refunds are not in this list.
function PaymentHistory() {
  const navigate = useNavigate();
  // The server has no limit, so the list starts with the last 30 days
  const [defaults] = useState(() => ({
    customer: "",
    method: "",
    from: getDayAfter(-DEFAULT_DAYS),
    to: getDayAfter(0),
  }));
  const [filters, setFilter] = useUrlFilters(defaults);
  const customers = useServerList("/customers/search");
  const customerList = Array.isArray(customers.data) ? customers.data : [];

  let problem = "";
  if (!filters.customer && !filters.from) {
    problem = "Choose a first date, or choose a customer to see all dates.";
  } else if (filters.from && filters.to && filters.from > filters.to) {
    problem = "The first date is after the last date.";
  }
  const { data, loading, error, reload } = useServerList(
    problem
      ? null
      : buildPath("/payments/search", {
          customerId: filters.customer,
          paymentMethod: filters.method,
          afterDate: toDayStartIso(filters.from),
          beforeDate: toDayEndIso(filters.to),
        })
  );
  const payments = Array.isArray(data) ? data : [];

  const renderDate = (label, name) => (
    <label className="debts-filter">
      {label}
      <input
        type="date"
        className="customers-input"
        max="9999-12-31"
        value={filters[name]}
        onChange={(e) => setFilter(name, e.target.value)}
      />
    </label>
  );

  return (
    <div className="customers debts">
      <div className="customers-header">
        <h2 className="customers-title">Payment History</h2>
      </div>

      <div className="customers-filters">
        <div className="debts-filter debts-filter--search">
          <label htmlFor="payments-customer">Customer</label>
          <Autocomplete
            id="payments-customer"
            autoHighlight
            options={customerList}
            loading={customers.loading}
            filterOptions={filterCustomers}
            getOptionLabel={getCustomerLabel}
            getOptionKey={(customer) => customer.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            value={
              customerList.find(
                (customer) => String(customer.id) === filters.customer
              ) ?? null
            }
            onChange={(event, customer) =>
              setFilter("customer", customer ? String(customer.id) : "")
            }
            renderInput={(params) => (
              <div ref={params.InputProps.ref}>
                <input
                  {...params.inputProps}
                  type="search"
                  className="customers-input"
                  placeholder="All customers - type a name or telephone"
                  onChange={(e) => {
                    params.inputProps.onChange(e);
                    // Clearing the box shows all customers again
                    if (e.target.value === "") setFilter("customer", "");
                  }}
                />
              </div>
            )}
          />
        </div>
        <label className="debts-filter">
          Method
          <select
            className="customers-input"
            value={filters.method}
            onChange={(e) => setFilter("method", e.target.value)}
          >
            <option value="">All methods</option>
            {Object.entries(PAYMENT_METHODS).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        {renderDate("From", "from")}
        {renderDate("To", "to")}
      </div>
      {customers.error && (
        <p>
          <LoadError
            message={`Customers not loaded: ${customers.error}`}
            onRetry={customers.reload}
          />
        </p>
      )}
      <p className="customers-hint">
        Money paid at checkout is included. Savings used on a bill are not.
      </p>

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
        <div className="customers-message">Loading payments...</div>
      ) : payments.length === 0 ? (
        <div className="customers-message">No payments match these filters.</div>
      ) : (
        <div className="customers-table-scroll" aria-busy={loading}>
          <table className="customers-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Customer</th>
                <th className="is-num">Amount</th>
                <th>Method</th>
                <th>Reference</th>
                <th>Received By</th>
                <th>Bills Paid</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((payment) => (
                <tr key={payment.id}>
                  <td className="is-nowrap">
                    {formatSriLankaTime(payment.paymentDate)}
                  </td>
                  <td className="is-name">
                    {payment.customer?.name || "No saved customer"}
                  </td>
                  <td className="is-num is-name">{formatMoney(payment.amount)}</td>
                  <td>
                    {PAYMENT_METHODS[payment.paymentMethod] ||
                      payment.paymentMethod}
                  </td>
                  <td>{payment.reference || "-"}</td>
                  <td>{payment.receivedBy?.firstName || "-"}</td>
                  <td>
                    {(payment.allocations ?? []).map((allocation) => (
                      <div key={allocation.id} className="is-nowrap">
                        <button
                          type="button"
                          className="debts-link"
                          aria-label={`View bill ${allocation.billId}`}
                          onClick={() =>
                            navigate("/history/show", {
                              state: { billid: allocation.billId, showBack: true },
                            })
                          }
                        >
                          {allocation.billId}
                        </button>
                        {formatMoney(allocation.amount)}
                      </div>
                    ))}
                    {payment.unallocatedCreditAmount > 0 && (
                      <div>
                        {formatMoney(payment.unallocatedCreditAmount)} added to
                        savings
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default PaymentHistory;
