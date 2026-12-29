import { useNavigate, useParams } from "react-router-dom";
import "../Customers.css";
import "../../Debts/Debts.css";
import { formatMoney } from "../../../../posApi";
import { toSriLankaDay } from "../../../../billHelpers";
import {
  RECORD_LABELS,
  getRecordBillIds,
  getRecordLabel,
  getRecordText,
} from "../../../../customerRecords";
import {
  buildPath,
  toDayEndIso,
  toDayStartIso,
  useServerList,
  useUrlFilters,
} from "../../../../paymentHelpers";

const NO_FILTERS = { type: "", from: "", to: "" };

// Every record of one customer. Type, direction and reference come from the
// server, and no running balance is worked out here.
function CustomerTransactions() {
  const { customerId } = useParams();
  const navigate = useNavigate();
  const [filters, setFilter] = useUrlFilters(NO_FILTERS);

  const problem =
    filters.from && filters.to && filters.from > filters.to
      ? "The first date is after the last date."
      : "";
  const { data, loading, error, reload } = useServerList(
    problem
      ? null
      : buildPath("/customers/transactions", {
          customerId,
          transactionType: filters.type,
          afterDate: toDayStartIso(filters.from),
          beforeDate: toDayEndIso(filters.to),
        })
  );
  // Newest first, the same as the customer details page
  const records = [...(data?.transactions ?? [])].reverse();
  const hasFilters = Object.values(filters).some(Boolean);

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
        <h2 className="customers-title">
          All Transactions{data?.customer ? ` - ${data.customer.name}` : ""}
        </h2>
        <button
          type="button"
          className="customers-btn customers-btn--secondary"
          onClick={() => navigate(-1)}
        >
          Back
        </button>
      </div>

      <div className="customers-filters">
        <label className="debts-filter">
          Type
          <select
            className="customers-input"
            value={filters.type}
            onChange={(e) => setFilter("type", e.target.value)}
          >
            <option value="">All types</option>
            {Object.entries(RECORD_LABELS).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        {renderDate("From", "from")}
        {renderDate("To", "to")}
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
        <div className="customers-message">Loading transactions...</div>
      ) : records.length === 0 ? (
        <div className="customers-message">
          {hasFilters
            ? "No transactions match these filters."
            : "This customer has no transactions yet."}
        </div>
      ) : (
        <div className="customers-table-scroll" aria-busy={loading}>
          <table className="customers-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>Reference</th>
                <th>Bill No</th>
                <th>Details</th>
                <th className="is-num">Debit</th>
                <th className="is-num">Credit</th>
              </tr>
            </thead>
            <tbody>
              {records.map((record) => {
                const billIds = getRecordBillIds(record);
                return (
                  <tr key={`${record.type}-${record.id}`}>
                    <td className="is-nowrap">{toSriLankaDay(record.date)}</td>
                    <td className="is-nowrap">{getRecordLabel(record.type)}</td>
                    <td>{record.reference || "-"}</td>
                    <td>
                      {billIds.length === 0 && "-"}
                      {billIds.map((billId) => (
                        <button
                          key={billId}
                          type="button"
                          className="debts-link"
                          aria-label={`View bill ${billId}`}
                          onClick={() =>
                            navigate("/history/show", {
                              state: { billid: billId, showBack: true },
                            })
                          }
                        >
                          {billId}
                        </button>
                      ))}
                    </td>
                    <td>{getRecordText(record)}</td>
                    <td className="is-num is-name">
                      {record.direction === "DEBIT"
                        ? formatMoney(record.amount)
                        : ""}
                    </td>
                    <td className="is-num is-name">
                      {record.direction === "CREDIT"
                        ? formatMoney(record.amount)
                        : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default CustomerTransactions;
