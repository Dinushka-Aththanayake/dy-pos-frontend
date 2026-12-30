import { useState } from "react";
import { useNavigate } from "react-router-dom";
import "../Customers/Customers.css";
import "../Debts/Debts.css";
import FindBill from "./FindBill/FindBill";
import ReturnWindow from "./ReturnWindow/ReturnWindow";
import CustomerSelect from "../CustomerSelect/CustomerSelect";
import { formatMoney, parseWholeNumber } from "../../../posApi";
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

const findFilterProblem = ({ customer, bill, from, to }) => {
  if (bill.trim()) {
    return parseWholeNumber(bill) >= 1 ? "" : "Enter a correct bill number.";
  }
  if (!customer && !from) {
    return "Choose a first date, or choose a customer to see all dates.";
  }
  return from && to && from > to ? "The first date is after the last date." : "";
};

// All customer returns. A new return starts by choosing its bill, here or on
// the bill itself.
function Returns() {
  const navigate = useNavigate();
  // The server has no limit, so the list starts with the last 30 days
  const [defaults] = useState(() => ({
    customer: "",
    bill: "",
    from: getDayAfter(-DEFAULT_DAYS),
    to: getDayAfter(0),
  }));
  const [filters, setFilter] = useUrlFilters(defaults);
  const billNumber = filters.bill.trim();
  const problem = findFilterProblem(filters);
  const { data, loading, error, reload } = useServerList(
    problem
      ? null
      : buildPath(
          "/returns/search",
          // A bill number shows all returns of that bill, whatever the date
          billNumber
            ? { billId: billNumber }
            : {
                customerId: filters.customer,
                afterDate: toDayStartIso(filters.from),
                beforeDate: toDayEndIso(filters.to),
              }
        )
  );
  const returns = Array.isArray(data) ? data : [];
  // The open window: "find", then the number of the chosen bill, or null
  const [openWindow, setOpenWindow] = useState(null);

  const renderDate = (label, name) => (
    <label className="debts-filter">
      {label}
      <input
        type="date"
        className="customers-input"
        max="9999-12-31"
        disabled={Boolean(billNumber)}
        value={filters[name]}
        onChange={(e) => setFilter(name, e.target.value)}
      />
    </label>
  );

  return (
    <div className="customers debts">
      <div className="customers-header">
        <h2 className="customers-title">Returns</h2>
        <button
          type="button"
          className="customers-btn customers-btn--primary"
          onClick={() => setOpenWindow("find")}
        >
          New Return
        </button>
      </div>

      <div className="customers-filters">
        <div className="debts-filter debts-filter--search">
          <label htmlFor="returns-customer">Customer</label>
          <CustomerSelect
            id="returns-customer"
            value={filters.customer}
            disabled={Boolean(billNumber)}
            placeholder="All customers - type a name or telephone"
            onChange={(id) => setFilter("customer", id)}
          />
        </div>
        <label className="debts-filter">
          Bill No
          <input
            type="text"
            inputMode="numeric"
            className="customers-input debts-amount"
            value={filters.bill}
            onChange={(e) => setFilter("bill", e.target.value)}
          />
        </label>
        {renderDate("From", "from")}
        {renderDate("To", "to")}
      </div>
      {openWindow === "find" && (
        <FindBill onChoose={setOpenWindow} onClose={() => setOpenWindow(null)} />
      )}
      {typeof openWindow === "number" && (
        <ReturnWindow
          billId={openWindow}
          onClose={(changed) => {
            setOpenWindow(null);
            if (changed) reload();
          }}
        />
      )}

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
        <div className="customers-message">Loading returns...</div>
      ) : returns.length === 0 ? (
        <div className="customers-message">No returns match these filters.</div>
      ) : (
        <div className="customers-table-scroll" aria-busy={loading}>
          <table className="customers-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Bill No</th>
                <th>Customer</th>
                <th>Items</th>
                <th className="is-num">Return Value</th>
                <th className="is-num">Off the Debt</th>
                <th className="is-num">Money Given Back</th>
                <th>Reason</th>
                <th>Done By</th>
              </tr>
            </thead>
            <tbody>
              {returns.map((record) => (
                <tr key={record.id}>
                  <td className="is-nowrap">{formatSriLankaTime(record.created)}</td>
                  <td>
                    <button
                      type="button"
                      className="debts-link"
                      aria-label={`View bill ${record.bill.id}`}
                      onClick={() =>
                        navigate("/history/show", {
                          state: { billid: record.bill.id, showBack: true },
                        })
                      }
                    >
                      {record.bill.id}
                    </button>
                  </td>
                  <td className="is-name">
                    {record.customer?.name || record.bill.customerName || "-"}
                  </td>
                  <td>
                    {(record.items ?? []).map((item) => (
                      <div key={item.id}>
                        {item.product?.name} x {item.quantity}
                      </div>
                    ))}
                  </td>
                  <td className="is-num is-name">
                    {formatMoney(record.totalReturnAmount)}
                  </td>
                  <td className="is-num">{formatMoney(record.appliedToBillDebt)}</td>
                  <td className="is-num">
                    {formatMoney(record.cashRefunded)}
                    {/* Old returns only; new ones always give the money back */}
                    {record.creditAdded > 0 && (
                      <div>{formatMoney(record.creditAdded)} not paid out</div>
                    )}
                  </td>
                  <td>{record.reason}</td>
                  <td>{record.processedBy?.firstName || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default Returns;
