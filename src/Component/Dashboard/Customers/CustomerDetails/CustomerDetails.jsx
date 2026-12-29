import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import "../Customers.css";
import CustomerForm from "../CustomerForm/CustomerForm";
import PaymentWindow from "../../Debts/PaymentWindow/PaymentWindow";
import { showConfirm, showDialog } from "../../../../dialogs";
import { formatMoney, getJson, isAdmin, postJson } from "../../../../posApi";
import { formatDateToLocalString } from "../../../../utils";
import {
  getRecordBillIds,
  getRecordLabel,
  getRecordText,
} from "../../../../customerRecords";

const STATUS_LABELS = {
  DRAFT: "On hold",
  UNPAID: "Unpaid",
  PARTIALLY_PAID: "Part paid",
  PAID: "Paid",
  WRITTEN_OFF: "Written off",
};

const BILL_FILTERS = {
  ALL: { label: "All bills", statuses: null },
  UNPAID: { label: "Unpaid", statuses: ["UNPAID", "PARTIALLY_PAID"] },
  COMPLETED: { label: "Completed", statuses: ["PAID", "WRITTEN_OFF"] },
  HOLD: { label: "On hold", statuses: ["DRAFT"] },
};

// Server dates are UTC; show the local day
const formatDay = (value) =>
  value ? formatDateToLocalString(new Date(value)).slice(0, 10) : "-";

function CustomerDetails() {
  const { customerId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const admin = isAdmin();

  const [customer, setCustomer] = useState(null);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  // null while loading
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState("");
  const [billFilter, setBillFilter] = useState("ALL");
  // null = payment window closed, {} = any bill, { billId } = one bill
  const [paying, setPaying] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    getJson(`/customers/summary?customerId=${encodeURIComponent(customerId)}`, {
      signal: controller.signal,
    })
      .then((data) => setCustomer(data))
      .catch((err) => {
        if (controller.signal.aborted) return;
        // Do not leave old money figures on screen
        setCustomer(null);
        setError(err.message);
      });
    return () => controller.abort();
  }, [customerId, reloadKey]);

  // Loaded separately, so the money figures show even if the history fails
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const id = encodeURIComponent(customerId);
    setHistory(null);
    setHistoryError("");
    Promise.all([
      getJson(`/bills/search?customerId=${id}`, { signal }),
      getJson(`/customers/transactions?customerId=${id}`, { signal }),
    ])
      .then(([bills, ledger]) =>
        setHistory({
          bills: Array.isArray(bills) ? bills : [],
          // Bills have their own table
          records: (ledger?.transactions ?? [])
            .filter((record) => record.type !== "BILL")
            .sort((a, b) => new Date(b.date) - new Date(a.date)),
        })
      )
      .catch((err) => {
        if (!signal.aborted) setHistoryError(err.message);
      });
    return () => controller.abort();
  }, [customerId, reloadKey]);

  const reload = () => setReloadKey((key) => key + 1);

  const handleBack = () => {
    // Opened from the debts page, so go back there
    if (location.state?.showBack) navigate(-1);
    else navigate("/customers", { state: { filters: location.state?.filters } });
  };

  const handleToggleActive = async () => {
    const action = customer.isActive ? "Deactivate" : "Reactivate";
    const debtNote =
      customer.isActive && customer.outstandingDebt > 0
        ? `\nThis customer still owes ${formatMoney(customer.outstandingDebt)}.`
        : "";
    setBusy(true);
    try {
      const confirmed = await showConfirm({
        title: `${action} customer`,
        message: `${action} ${customer.name}?${debtNote}`,
      });
      if (!confirmed) return;
      await postJson("/customers/update", {
        id: customer.id,
        isActive: !customer.isActive,
      });
      reload();
    } catch (err) {
      await showDialog({
        type: "error",
        title: `${action} Failed`,
        message: err.message,
      });
    } finally {
      setBusy(false);
    }
  };

  const backButton = (
    <button
      type="button"
      className="customers-btn customers-btn--secondary"
      onClick={handleBack}
    >
      Back
    </button>
  );

  if (!customer) {
    return (
      <div className="customers">
        <div className="customers-header">
          <h2 className="customers-title">Customer Details</h2>
          {backButton}
        </div>
        {error ? (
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
        ) : (
          <div className="customers-message">Loading customer...</div>
        )}
      </div>
    );
  }

  const { statuses } = BILL_FILTERS[billFilter];
  const allBills = history?.bills ?? [];
  const bills = statuses
    ? allBills.filter((bill) => statuses.includes(bill.paymentStatus))
    : allBills;
  const records = history?.records ?? [];
  const hasLimit = customer.creditLimit !== null;

  return (
    <div className="customers">
      <div className="customers-header">
        <h2 className="customers-title">
          {customer.name}
          {!customer.isActive && <span className="customers-tag">Inactive</span>}
        </h2>
        <div className="customers-row-actions">
          {backButton}
          {customer.outstandingDebt > 0 && (
            <button
              type="button"
              className="customers-btn customers-btn--primary"
              disabled={busy}
              onClick={() => setPaying({})}
            >
              Take payment
            </button>
          )}
          <button
            type="button"
            className="customers-btn customers-btn--secondary"
            onClick={() => navigate(`/customers/${customer.id}/transactions`)}
          >
            All transactions
          </button>
          <button
            type="button"
            className="customers-btn customers-btn--primary"
            disabled={busy}
            onClick={() => setEditing(true)}
          >
            Edit
          </button>
          {admin && (
            <button
              type="button"
              className={`customers-btn ${
                customer.isActive ? "customers-btn--danger" : "customers-btn--secondary"
              }`}
              disabled={busy}
              onClick={handleToggleActive}
            >
              {customer.isActive ? "Deactivate" : "Reactivate"}
            </button>
          )}
        </div>
      </div>

      <section className="customers-panel" aria-label="Contact details">
        <dl className="customers-facts">
          <div>
            <dt>Telephone</dt>
            <dd>{customer.telephone}</dd>
          </div>
          <div>
            <dt>Type</dt>
            <dd>{customer.type === "WHOLESALE" ? "Wholesale" : "Retail"}</dd>
          </div>
          <div>
            <dt>Vehicle Number</dt>
            <dd>{customer.numPlate || "-"}</dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd>{customer.address || "-"}</dd>
          </div>
          <div className="is-wide">
            <dt>Notes</dt>
            <dd>{customer.notes || "-"}</dd>
          </div>
        </dl>
      </section>

      <section className="customers-panel" aria-label="Credit and debt">
        <dl className="customers-facts customers-facts--money">
          <div>
            <dt>Total Debt</dt>
            <dd>{formatMoney(customer.outstandingDebt)}</dd>
          </div>
          <div>
            <dt>Overdue Debt</dt>
            <dd className={customer.overdueDebt > 0 ? "is-overdue" : undefined}>
              {formatMoney(customer.overdueDebt)}
            </dd>
          </div>
          <div>
            <dt>Savings</dt>
            <dd>{formatMoney(customer.creditBalance)}</dd>
          </div>
          <div>
            <dt>Credit Limit</dt>
            <dd>{hasLimit ? formatMoney(customer.creditLimit) : "No limit"}</dd>
          </div>
          <div>
            <dt>Available Credit</dt>
            <dd>{hasLimit ? formatMoney(customer.availableCredit) : "No limit"}</dd>
          </div>
          <div>
            <dt>Credit Period</dt>
            <dd>{customer.creditPeriodDays} days</dd>
          </div>
        </dl>
      </section>

      {historyError ? (
        <div className="customers-message customers-message--error" role="alert">
          <p>{historyError}</p>
          <button
            type="button"
            className="customers-btn customers-btn--secondary"
            onClick={reload}
          >
            Try again
          </button>
        </div>
      ) : !history ? (
        <div className="customers-message">Loading bills and payments...</div>
      ) : (
        <>
          <div className="customers-section-head">
            <h3 className="customers-subtitle">Bills</h3>
            <select
              className="customers-input"
              aria-label="Show bills"
              value={billFilter}
              onChange={(e) => setBillFilter(e.target.value)}
            >
              {Object.entries(BILL_FILTERS).map(([key, filter]) => (
                <option key={key} value={key}>
                  {`${filter.label} (${
                    filter.statuses
                      ? allBills.filter((bill) =>
                          filter.statuses.includes(bill.paymentStatus)
                        ).length
                      : allBills.length
                  })`}
                </option>
              ))}
            </select>
          </div>
          {bills.length === 0 ? (
            <div className="customers-message">
              {allBills.length === 0
                ? "This customer has no bills yet."
                : "No bills of this kind."}
            </div>
          ) : (
            <div className="customers-table-scroll">
              <table className="customers-table customers-table--bills">
                <thead>
                  <tr>
                    <th>Bill No</th>
                    <th>Branch</th>
                    <th>Date</th>
                    <th>Due Date</th>
                    <th className="is-num">Total</th>
                    <th className="is-num">Paid</th>
                    <th className="is-num">Returned</th>
                    <th className="is-num">Written Off</th>
                    <th className="is-num">Remaining</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map((bill) => {
                    // The server only works out the amounts when a bill is completed
                    const money = (value) =>
                      bill.paymentStatus === "DRAFT" ? "-" : formatMoney(value);
                    return (
                      <tr key={bill.id}>
                        <td>{bill.id}</td>
                        <td>{bill.branch?.name || "-"}</td>
                        <td className="is-nowrap">
                          {formatDay(bill.finalized || bill.created)}
                        </td>
                        <td className="is-nowrap">{formatDay(bill.dueDate)}</td>
                        <td className="is-num">{money(bill.totalAmount)}</td>
                        <td className="is-num">{money(bill.paidAmount)}</td>
                        <td className="is-num">{money(bill.returnedAmount)}</td>
                        <td className="is-num">{money(bill.writtenOffAmount)}</td>
                        <td className="is-num is-name">
                          {money(bill.remainingAmount)}
                        </td>
                        <td>
                          {STATUS_LABELS[bill.paymentStatus] || bill.paymentStatus}
                          {bill.isOverdue && (
                            <span className="customers-tag customers-tag--overdue">
                              Overdue
                            </span>
                          )}
                        </td>
                        <td>
                          <div className="customers-row-actions">
                            <button
                              type="button"
                              className="customers-btn customers-btn--secondary customers-btn--sm"
                              aria-label={`View bill ${bill.id}`}
                              onClick={() =>
                                navigate("/history/show", {
                                  state: { billid: bill.id },
                                })
                              }
                            >
                              View
                            </button>
                            {BILL_FILTERS.UNPAID.statuses.includes(
                              bill.paymentStatus
                            ) && (
                              <button
                                type="button"
                                className="customers-btn customers-btn--primary customers-btn--sm"
                                aria-label={`Pay bill ${bill.id}`}
                                onClick={() => setPaying({ billId: bill.id })}
                              >
                                Pay
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <h3 className="customers-subtitle">Payments, Returns and Other Records</h3>
          {records.length === 0 ? (
            <div className="customers-message">No payments or returns yet.</div>
          ) : (
            <div className="customers-table-scroll">
              <table className="customers-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Reference</th>
                    <th>Bill No</th>
                    <th>Details</th>
                    <th className="is-num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((record) => (
                    <tr key={`${record.type}-${record.id}`}>
                      <td className="is-nowrap">{formatDay(record.date)}</td>
                      <td className="is-nowrap">
                        {getRecordLabel(record.type)}
                      </td>
                      <td>{record.reference}</td>
                      <td>{getRecordBillIds(record).join(", ") || "-"}</td>
                      <td>{getRecordText(record)}</td>
                      <td className="is-num is-name">{formatMoney(record.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {paying && (
        <PaymentWindow
          customerId={customer.id}
          billId={paying.billId}
          onClose={(changed) => {
            setPaying(null);
            if (changed) reload();
          }}
        />
      )}

      {editing && (
        <CustomerForm
          customer={customer}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            reload();
          }}
        />
      )}
    </div>
  );
}

export default CustomerDetails;
