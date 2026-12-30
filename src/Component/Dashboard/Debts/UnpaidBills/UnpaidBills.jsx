import { useState } from "react";
import { useNavigate } from "react-router-dom";
import "../../Customers/Customers.css";
import "../Debts.css";
import PaymentWindow from "../PaymentWindow/PaymentWindow";
import WriteOffWindow from "../WriteOffWindow/WriteOffWindow";
import LoadError from "../../LoadError/LoadError";
import { formatMoney, isAdmin } from "../../../../posApi";
import { BILL_STATUS_LABELS, toSriLankaDay } from "../../../../billHelpers";
import {
  buildPath,
  toDayEndIso,
  toDayStartIso,
  useServerList,
  useUrlFilters,
} from "../../../../paymentHelpers";

const NO_FILTERS = {
  search: "",
  branch: "",
  saleType: "",
  status: "",
  from: "",
  to: "",
  overdue: "",
};

const formatDay = (date) => (date ? toSriLankaDay(date) : "-");

// Bills that are not fully paid. The totals come from the server.
function UnpaidBills() {
  const navigate = useNavigate();
  const [filters, setFilter] = useUrlFilters(NO_FILTERS);
  // The bill the payment window was opened for
  const [paying, setPaying] = useState(null);
  const [writingOffId, setWritingOffId] = useState(null);
  const admin = isAdmin();
  const branches = useServerList("/branches/findAll");

  const problem =
    filters.from && filters.to && filters.from > filters.to
      ? "The first due date is after the last due date."
      : "";
  const { data, loading, error, reload } = useServerList(
    problem
      ? null
      : buildPath("/bills/outstanding", {
          search: filters.search.trim(),
          branchId: filters.branch,
          saleType: filters.saleType,
          paymentStatus: filters.status,
          dueAfter: toDayStartIso(filters.from),
          dueBefore: toDayEndIso(filters.to),
          overdueOnly: filters.overdue,
        })
  );
  const bills = data?.bills ?? [];
  const hasFilters = Object.values(filters).some(Boolean);

  const renderSelect = (label, name, options) => (
    <label className="debts-filter">
      {label}
      <select
        className="customers-input"
        value={filters[name]}
        onChange={(e) => setFilter(name, e.target.value)}
      >
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );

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
        <h2 className="customers-title">Unpaid Bills</h2>
      </div>

      <div className="customers-filters">
        <label className="debts-filter debts-filter--search">
          Search
          <input
            type="text"
            className="customers-input"
            placeholder="Bill No, Name, Telephone or Vehicle Number..."
            value={filters.search}
            onChange={(e) => setFilter("search", e.target.value)}
          />
        </label>
        {renderSelect("Branch", "branch", [
          ["", "All branches"],
          ...(Array.isArray(branches.data) ? branches.data : []).map((branch) => [
            String(branch.id),
            branch.name,
          ]),
        ])}
        {renderSelect("Sale type", "saleType", [
          ["", "All types"],
          ["RETAIL", "Retail"],
          ["WHOLESALE", "Wholesale"],
        ])}
        {renderSelect("Status", "status", [
          ["", "Unpaid and part paid"],
          ["UNPAID", BILL_STATUS_LABELS.UNPAID],
          ["PARTIALLY_PAID", BILL_STATUS_LABELS.PARTIALLY_PAID],
        ])}
        {renderDate("Due from", "from")}
        {renderDate("Due to", "to")}
        <label className="debts-check">
          <input
            type="checkbox"
            checked={filters.overdue === "true"}
            onChange={(e) => setFilter("overdue", e.target.checked ? "true" : "")}
          />
          Overdue only
        </label>
      </div>
      {branches.error && (
        <p>
          <LoadError
            message={`Branches not loaded: ${branches.error}`}
            onRetry={branches.reload}
          />
        </p>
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
        <div className="customers-message">Loading unpaid bills...</div>
      ) : (
        <>
          <section className="customers-panel" aria-label="Totals of this list">
            <dl className="customers-facts customers-facts--money">
              <div>
                <dt>Total Unpaid</dt>
                <dd>{formatMoney(data.totalOutstandingAmount)}</dd>
              </div>
              <div>
                <dt>Total Overdue</dt>
                <dd
                  className={data.totalOverdueAmount > 0 ? "is-overdue" : undefined}
                >
                  {formatMoney(data.totalOverdueAmount)}
                </dd>
              </div>
              <div>
                <dt>Bills</dt>
                <dd>{data.count}</dd>
              </div>
            </dl>
          </section>
          {bills.length === 0 ? (
            <div className="customers-message">
              {hasFilters ? "No bills match these filters." : "No unpaid bills."}
            </div>
          ) : (
            <div className="customers-table-scroll" aria-busy={loading}>
              <table className="customers-table customers-table--bills">
                <thead>
                  <tr>
                    <th>Bill No</th>
                    <th>Customer</th>
                    <th>Branch</th>
                    <th>Sale Type</th>
                    <th>Due Date</th>
                    <th className="is-num">Total</th>
                    <th className="is-num">Paid</th>
                    <th className="is-num">Remaining</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map((bill) => (
                    <tr key={bill.id}>
                      <td>{bill.id}</td>
                      <td>
                        <span className="is-name">
                          {bill.customer?.name || bill.customerName || "-"}
                        </span>
                        <br />
                        {bill.customer?.telephone || bill.customerTelephone}
                      </td>
                      <td>{bill.branch?.name || "-"}</td>
                      <td>
                        {bill.saleType === "WHOLESALE" ? "Wholesale" : "Retail"}
                      </td>
                      <td
                        className={
                          bill.isOverdue ? "is-nowrap is-overdue" : "is-nowrap"
                        }
                      >
                        {formatDay(bill.dueDate)}
                      </td>
                      <td className="is-num">{formatMoney(bill.totalAmount)}</td>
                      <td className="is-num">{formatMoney(bill.paidAmount)}</td>
                      <td className="is-num is-name">
                        {formatMoney(bill.remainingAmount)}
                      </td>
                      <td>
                        {BILL_STATUS_LABELS[bill.paymentStatus] ||
                          bill.paymentStatus}
                        {bill.isOverdue && (
                          <span className="customers-tag customers-tag--overdue">
                            Overdue
                          </span>
                        )}
                      </td>
                      <td>
                        <div className="customers-row-actions debts-bill-actions">
                          <button
                            type="button"
                            className="customers-btn customers-btn--secondary customers-btn--sm"
                            aria-label={`View bill ${bill.id}`}
                            onClick={() =>
                              navigate("/history/show", {
                                state: { billid: bill.id, showBack: true },
                              })
                            }
                          >
                            View
                          </button>
                          {/* Without a saved customer there is nobody to pay */}
                          {bill.customer && (
                            <button
                              type="button"
                              className="customers-btn customers-btn--primary customers-btn--sm"
                              aria-label={`Pay bill ${bill.id}`}
                              onClick={() => setPaying(bill)}
                            >
                              Pay
                            </button>
                          )}
                          {admin && (
                            <button
                              type="button"
                              className="customers-btn customers-btn--danger customers-btn--sm"
                              aria-label={`Write off bill ${bill.id}`}
                              onClick={() => setWritingOffId(bill.id)}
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

      {writingOffId && (
        <WriteOffWindow
          billId={writingOffId}
          onClose={(changed) => {
            setWritingOffId(null);
            if (changed) reload();
          }}
        />
      )}
      {paying && (
        <PaymentWindow
          customerId={paying.customer.id}
          billId={paying.id}
          onClose={(changed) => {
            setPaying(null);
            if (changed) reload();
          }}
        />
      )}
    </div>
  );
}

export default UnpaidBills;
