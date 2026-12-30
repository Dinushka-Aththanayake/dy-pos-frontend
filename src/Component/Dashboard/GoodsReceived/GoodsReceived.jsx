import { useState } from "react";
import { useNavigate } from "react-router-dom";
import "../Customers/Customers.css";
import "../Debts/Debts.css";
import CustomerSelect from "../CustomerSelect/CustomerSelect";
import { formatMoney, isAdmin } from "../../../posApi";
import { getDayAfter } from "../../../billHelpers";
import {
  buildPath,
  formatSriLankaTime,
  toDayEndIso,
  toDayStartIso,
  useServerList,
  useUrlFilters,
} from "../../../paymentHelpers";

const DEFAULT_DAYS = 30;

const findFilterProblem = ({ customer, from, to }) => {
  if (!customer && !from) {
    return "Choose a first date, or choose a customer to see all dates.";
  }
  return from && to && from > to ? "The first date is after the last date." : "";
};

// Goods that customers gave instead of money. Only an admin can add them.
function GoodsReceived() {
  const navigate = useNavigate();
  // The server has no limit, so the list starts with the last 30 days
  const [defaults] = useState(() => ({
    customer: "",
    from: getDayAfter(-DEFAULT_DAYS),
    to: getDayAfter(0),
  }));
  const [filters, setFilter] = useUrlFilters(defaults);
  const problem = findFilterProblem(filters);
  const { data, loading, error, reload } = useServerList(
    problem
      ? null
      : buildPath("/goodsReceipts/search", {
          customerId: filters.customer,
          afterDate: toDayStartIso(filters.from),
          beforeDate: toDayEndIso(filters.to),
        })
  );
  const receipts = Array.isArray(data) ? data : [];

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
        <h2 className="customers-title">Goods Received</h2>
        {isAdmin() && (
          <button
            type="button"
            className="customers-btn customers-btn--primary"
            onClick={() => navigate("/goods-received/new")}
          >
            New goods received
          </button>
        )}
      </div>

      <div className="customers-filters">
        <div className="debts-filter debts-filter--search">
          <label htmlFor="goods-customer">Customer</label>
          <CustomerSelect
            id="goods-customer"
            value={filters.customer}
            placeholder="All customers - type a name or telephone"
            onChange={(id) => setFilter("customer", id)}
          />
        </div>
        {renderDate("From", "from")}
        {renderDate("To", "to")}
      </div>
      <p className="customers-hint">
        Goods that customers gave instead of money. This is not money received.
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
        <div className="customers-message">Loading goods received...</div>
      ) : receipts.length === 0 ? (
        <div className="customers-message">
          No goods received match these filters.
        </div>
      ) : (
        <div className="customers-table-scroll" aria-busy={loading}>
          <table className="customers-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Customer</th>
                <th>Items</th>
                <th className="is-num">Goods Value</th>
                <th>Off the Debt</th>
                <th className="is-num">More Than the Debt</th>
                <th>Notes</th>
                <th>Received By</th>
              </tr>
            </thead>
            <tbody>
              {receipts.map((receipt) => (
                <tr key={receipt.id}>
                  <td className="is-nowrap">
                    {formatSriLankaTime(receipt.receivedDate)}
                  </td>
                  <td className="is-name">{receipt.customer?.name || "-"}</td>
                  <td>
                    {(receipt.items ?? []).map((item) => (
                      <div key={item.id}>
                        {item.product?.name} x {item.quantity} at{" "}
                        {formatMoney(item.unitValue)}
                      </div>
                    ))}
                  </td>
                  <td className="is-num is-name">{formatMoney(receipt.totalValue)}</td>
                  <td>
                    {(receipt.allocations ?? []).map((allocation) => (
                      <div key={allocation.id} className="is-nowrap">
                        Bill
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
                    {(receipt.allocations ?? []).length === 0 && "-"}
                  </td>
                  <td className="is-num">
                    {formatMoney(receipt.unallocatedCreditAmount)}
                  </td>
                  <td>{receipt.notes || "-"}</td>
                  <td>{receipt.receivedBy?.firstName || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default GoodsReceived;
