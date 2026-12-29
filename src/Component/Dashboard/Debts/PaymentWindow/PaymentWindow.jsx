/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog } from "@mui/material";
import "../../Billing/Billing.css";
import "../../Billing/Checkout/Checkout.css";
import "./PaymentWindow.css";
import { formatMoney, isAdmin, parseMoney } from "../../../../posApi";
import {
  BILL_STATUS_LABELS,
  PAYMENT_METHODS,
  fromCents,
  getDayAfter,
  toCents,
  toSriLankaDay,
} from "../../../../billHelpers";
import {
  buildPaymentBody,
  clearPendingPayment,
  findNewPayments,
  findPaymentDayProblem,
  formatSriLankaTime,
  loadCustomerSummary,
  readPendingPayment,
  recordPayment,
} from "../../../../paymentHelpers";

// A double click on Continue must not also press Save in the same place
const CONFIRM_DELAY_MS = 600;
const MAX_REFERENCE = 100;

const formatCents = (cents) => formatMoney(fromCents(cents));

const getUnpaidBills = (customer) =>
  (customer?.unpaidBills ?? []).filter((bill) => toCents(bill.remainingAmount) > 0);

// Changes when the debt or any unpaid bill changes
const getDebtMark = (customer) =>
  JSON.stringify([
    toCents(customer.outstandingDebt),
    getUnpaidBills(customer)
      .map((bill) => [bill.id, toCents(bill.remainingAmount)])
      .sort((a, b) => a[0] - b[0]),
  ]);

// Takes a payment for the debt of one customer. Used by the debts, unpaid
// bills and customer details pages. onClose gets true when the page behind
// must load again.
function PaymentWindow({ customerId, billId, onClose }) {
  const admin = isAdmin();
  const [stage, setStage] = useState(() =>
    readPendingPayment(customerId) ? "unknown" : "form"
  );
  const [customer, setCustomer] = useState(null);
  const [loadError, setLoadError] = useState("");

  const [chooseBills, setChooseBills] = useState(Boolean(billId));
  const [amountText, setAmountText] = useState("");
  // The typed amount of every ticked bill, by bill number
  const [picks, setPicks] = useState({});
  const [method, setMethod] = useState("CASH");
  const [receivedText, setReceivedText] = useState("");
  // Empty means now, so a window left open over midnight stays correct
  const [day, setDay] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");

  const [error, setError] = useState(() =>
    readPendingPayment(customerId)
      ? "An earlier payment of this customer got no answer from the server. " +
        "Check if it was saved before taking another payment."
      : ""
  );
  const [busy, setBusy] = useState(false);
  // Locks at once; the disabled buttons only appear after the next redraw
  const busyRef = useRef(false);
  const confirmShownRef = useRef(0);
  const changedRef = useRef(false);
  const firstLoadRef = useRef(true);
  const [found, setFound] = useState([]);
  const [result, setResult] = useState(null);

  /* Customer --------------------------------------------------------- */

  const showCustomer = useCallback(
    (summary) => {
      const bills = getUnpaidBills(summary);
      setCustomer(summary);
      if (firstLoadRef.current) {
        firstLoadRef.current = false;
        const chosen = bills.find((bill) => bill.id === billId);
        if (chosen) {
          setPicks({ [chosen.id]: Number(chosen.remainingAmount).toFixed(2) });
        } else if (billId && !readPendingPayment(customerId)) {
          setError(`Bill ${billId} has nothing left to pay.`);
        }
        return;
      }
      // A bill that was paid meanwhile cannot stay chosen
      setPicks((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([id]) =>
            bills.some((bill) => bill.id === Number(id))
          )
        )
      );
    },
    [billId, customerId]
  );

  const loadCustomer = useCallback(() => {
    setLoadError("");
    return loadCustomerSummary(customerId)
      .then(showCustomer)
      .catch((err) => {
        setCustomer(null);
        setLoadError(err.message);
      });
  }, [customerId, showCustomer]);

  useEffect(() => {
    loadCustomer();
  }, [loadCustomer]);

  /* Amounts ---------------------------------------------------------- */

  const unpaidBills = getUnpaidBills(customer);
  const debtCents = toCents(customer?.outstandingDebt);
  const chosenBills = unpaidBills
    .filter((bill) => bill.id in picks)
    .map((bill) => ({
      billId: bill.id,
      value: parseMoney(picks[bill.id]),
      cents: toCents(parseMoney(picks[bill.id])),
      maxCents: toCents(bill.remainingAmount),
    }));
  const amountCents = chooseBills
    ? chosenBills.reduce((sum, bill) => sum + bill.cents, 0)
    : toCents(parseMoney(amountText));

  const receivedValue = method === "CASH" ? parseMoney(receivedText) : null;
  const changeCents =
    receivedValue == null
      ? 0
      : Math.max(0, toCents(receivedValue) - amountCents);

  const findProblem = () => {
    if (chooseBills) {
      if (chosenBills.length === 0) return "Choose at least one bill.";
      for (const bill of chosenBills) {
        if (bill.value == null || bill.cents <= 0) {
          return `Enter the amount to pay for bill ${bill.billId}, or untick it.`;
        }
        if (bill.cents > bill.maxCents) {
          return `Bill ${bill.billId} has only ${formatCents(bill.maxCents)} left to pay.`;
        }
      }
    } else {
      if (parseMoney(amountText) == null || amountCents <= 0) {
        return "Enter the amount to pay.";
      }
      if (amountCents > debtCents) {
        return (
          `The amount cannot be more than the debt, ${formatCents(debtCents)}. ` +
          "Enter only the money you keep. Type the cash you were given in " +
          "Cash received to see the change."
        );
      }
    }
    if (receivedValue === undefined) return "Enter the cash received correctly.";
    if (receivedValue !== null && toCents(receivedValue) < amountCents) {
      return "The cash received is less than the amount to pay.";
    }
    return day ? findPaymentDayProblem(day) : "";
  };

  /* Actions ---------------------------------------------------------- */

  const runOnce = async (action) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const showResult = (saved) => {
    clearPendingPayment(customerId);
    changedRef.current = true;
    setError("");
    setResult(saved);
    setStage("done");
  };

  // Shows the form again with the newest debt and bills
  const checkAgain = async (message, summary) => {
    changedRef.current = true;
    setStage("form");
    setError(message);
    if (summary) showCustomer(summary);
    else await loadCustomer();
  };

  const handleContinue = (e) => {
    e.preventDefault();
    const problem = findProblem();
    setError(problem);
    if (problem) return;
    confirmShownRef.current = Date.now();
    setStage("confirm");
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (Date.now() - confirmShownRef.current < CONFIRM_DELAY_MS) return;
    runOnce(async () => {
      setError("");
      let latest;
      try {
        latest = await loadCustomerSummary(customerId);
      } catch (err) {
        setError(`The payment was not sent. ${err.message}`);
        return;
      }
      // The server turns money above the debt into savings without an error
      if (getDebtMark(latest) !== getDebtMark(customer)) {
        await checkAgain(
          "Nothing was saved. The debt of this customer changed a moment ago. " +
            "Please check the amounts and try again.",
          latest
        );
        return;
      }
      try {
        const saved = await recordPayment(
          buildPaymentBody({
            customerId: customer.id,
            amountCents,
            method,
            day: admin ? day : "",
            reference,
            notes,
            bills: chooseBills ? chosenBills : null,
          })
        );
        showResult(saved);
      } catch (err) {
        if (err.unknown) {
          changedRef.current = true;
          setStage("unknown");
          setError(
            `${err.message}\nThe payment may already be saved. ` +
              "Check before trying again."
          );
        } else if (err.status >= 400) {
          await checkAgain(`The payment was not saved. ${err.message}`);
        } else {
          setError(`The payment was not sent. ${err.message}`);
        }
      }
    });
  };

  const handleCheck = () =>
    runOnce(async () => {
      try {
        const payments = await findNewPayments(customerId);
        setFound(payments);
        setError("");
        setStage("found");
      } catch (err) {
        setError(
          `${err.message}\nIt is still not known if the payment was saved. ` +
            "Do not take it again yet."
        );
      }
    });

  // Staff looked at the payments and say this one is not there
  const handleTryAgain = () =>
    runOnce(async () => {
      clearPendingPayment(customerId);
      await checkAgain("");
    });

  const handleClose = () => {
    if (!busyRef.current) onClose(changedRef.current);
  };

  // Enter held down must not go through the next step by itself
  const ignoreHeldEnter = (e) => {
    if (e.key === "Enter" && e.repeat) e.preventDefault();
  };

  const change = (setValue) => (e) => {
    setValue(e.target.value);
    setError("");
  };

  const handlePick = (bill, ticked) => {
    setError("");
    setPicks((current) => {
      const next = { ...current };
      if (ticked) next[bill.id] = Number(bill.remainingAmount).toFixed(2);
      else delete next[bill.id];
      return next;
    });
  };

  /* Parts ------------------------------------------------------------ */

  const errorText = error && (
    <p className="checkout-error" role="alert">
      {error}
    </p>
  );

  const changeRow = changeCents > 0 && (
    <div className="checkout-row checkout-row--change">
      <span>Change to give</span>
      <strong>{formatCents(changeCents)}</strong>
    </div>
  );

  const renderForm = () => (
    <form
      key="form"
      className="billing checkout"
      onSubmit={handleContinue}
      onKeyDown={ignoreHeldEnter}
      noValidate
    >
      <h2 className="checkout-title" id="payment-title">
        Take payment{customer ? ` - ${customer.name}` : ""}
      </h2>
      {!customer ? (
        <div className="checkout-message" role={loadError ? "alert" : "status"}>
          {loadError || "Loading customer..."}
          {loadError && (
            <button
              type="button"
              className="billing-btn billing-btn--secondary billing-btn--sm"
              onClick={loadCustomer}
            >
              Try again
            </button>
          )}
        </div>
      ) : (
        <>
          <dl className="payment-facts">
            <div>
              <dt>Total debt</dt>
              <dd>{formatMoney(customer.outstandingDebt)}</dd>
            </div>
            <div>
              <dt>Overdue debt</dt>
              <dd className={customer.overdueDebt > 0 ? "is-overdue" : undefined}>
                {formatMoney(customer.overdueDebt)}
              </dd>
            </div>
            <div>
              <dt>Unpaid bills</dt>
              <dd>{customer.unpaidBillCount}</dd>
            </div>
          </dl>
          {unpaidBills.length === 0 ? (
            <p className="checkout-note">This customer owes nothing.</p>
          ) : (
            <fieldset className="checkout-fields" disabled={busy}>
              <div
                className="checkout-modes"
                role="radiogroup"
                aria-label="Bills to pay"
              >
                {[
                  [false, "Oldest bills first"],
                  [true, "Choose bills"],
                ].map(([value, text]) => (
                  <label key={text} className="checkout-choice">
                    <input
                      type="radio"
                      name="payment-mode"
                      checked={chooseBills === value}
                      onChange={() => {
                        setChooseBills(value);
                        setError("");
                      }}
                    />
                    {text}
                  </label>
                ))}
              </div>

              <div className="payment-bills">
                <table>
                  <thead>
                    <tr>
                      {chooseBills && <th aria-label="Pay this bill" />}
                      <th>Bill</th>
                      <th>Date</th>
                      <th>Due Date</th>
                      <th className="is-num">Remaining</th>
                      {chooseBills && <th className="is-num">Pay now</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {unpaidBills.map((bill) => (
                      <tr key={bill.id}>
                        {chooseBills && (
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Pay bill ${bill.id}`}
                              checked={bill.id in picks}
                              onChange={(e) => handlePick(bill, e.target.checked)}
                            />
                          </td>
                        )}
                        <td>{bill.id}</td>
                        <td>{toSriLankaDay(bill.finalized || bill.created)}</td>
                        <td className={bill.isOverdue ? "is-overdue" : undefined}>
                          {bill.dueDate ? toSriLankaDay(bill.dueDate) : "-"}
                          {bill.isOverdue && " Overdue"}
                        </td>
                        <td className="is-num">
                          {formatMoney(bill.remainingAmount)}
                        </td>
                        {chooseBills && (
                          <td className="is-num">
                            {bill.id in picks && (
                              <input
                                type="text"
                                inputMode="decimal"
                                className="billing-input checkout-amount"
                                aria-label={`Amount for bill ${bill.id}`}
                                onFocus={(e) => e.target.select()}
                                value={picks[bill.id]}
                                onChange={(e) => {
                                  const { value } = e.target;
                                  setError("");
                                  setPicks((current) => ({
                                    ...current,
                                    [bill.id]: value,
                                  }));
                                }}
                              />
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {chooseBills ? (
                <div className="checkout-row checkout-row--total">
                  <span>Amount to pay</span>
                  <strong>{formatCents(amountCents)}</strong>
                </div>
              ) : (
                <div className="checkout-row">
                  <label htmlFor="payment-amount">Amount to pay</label>
                  <div className="payment-amount">
                    <button
                      type="button"
                      className="billing-btn billing-btn--secondary billing-btn--sm"
                      onClick={() => {
                        setAmountText(fromCents(debtCents).toFixed(2));
                        setError("");
                      }}
                    >
                      Pay full debt
                    </button>
                    <input
                      id="payment-amount"
                      type="text"
                      inputMode="decimal"
                      className="billing-input checkout-amount"
                      autoFocus
                      value={amountText}
                      onChange={change(setAmountText)}
                    />
                  </div>
                </div>
              )}

              <div className="checkout-pair">
                <div className="billing-field">
                  <label className="billing-label" htmlFor="payment-method">
                    Method
                  </label>
                  <select
                    id="payment-method"
                    className="billing-input"
                    value={method}
                    onChange={change(setMethod)}
                  >
                    {Object.entries(PAYMENT_METHODS).map(([value, text]) => (
                      <option key={value} value={value}>
                        {text}
                      </option>
                    ))}
                  </select>
                </div>
                {method === "CASH" && (
                  <div className="billing-field">
                    <label className="billing-label" htmlFor="payment-received">
                      Cash received (optional)
                    </label>
                    <input
                      id="payment-received"
                      type="text"
                      inputMode="decimal"
                      className="billing-input"
                      value={receivedText}
                      onChange={change(setReceivedText)}
                    />
                  </div>
                )}
                <div className="billing-field">
                  <label className="billing-label" htmlFor="payment-day">
                    Payment date
                  </label>
                  <input
                    id="payment-day"
                    type="date"
                    className="billing-input"
                    max={getDayAfter(0)}
                    // Only an admin may enter an older date
                    disabled={!admin}
                    value={day || getDayAfter(0)}
                    onChange={change(setDay)}
                  />
                </div>
                <div className="billing-field">
                  <label className="billing-label" htmlFor="payment-reference">
                    Reference (optional)
                  </label>
                  <input
                    id="payment-reference"
                    type="text"
                    className="billing-input"
                    maxLength={MAX_REFERENCE}
                    value={reference}
                    onChange={change(setReference)}
                  />
                </div>
              </div>
              <div className="billing-field">
                <label className="billing-label" htmlFor="payment-notes">
                  Notes (optional)
                </label>
                <input
                  id="payment-notes"
                  type="text"
                  className="billing-input"
                  value={notes}
                  onChange={change(setNotes)}
                />
              </div>
              {changeRow}
            </fieldset>
          )}
        </>
      )}
      {errorText}
      <div className="checkout-actions">
        <button
          type="button"
          className="billing-btn billing-btn--secondary"
          onClick={handleClose}
          disabled={busy}
        >
          Back
        </button>
        <button
          type="submit"
          className="billing-btn billing-btn--primary"
          disabled={busy || unpaidBills.length === 0}
        >
          Continue
        </button>
      </div>
    </form>
  );

  const renderConfirm = () => (
    <form
      key="confirm"
      className="billing checkout"
      onSubmit={handleSave}
      onKeyDown={ignoreHeldEnter}
      noValidate
    >
      <h2 className="checkout-title" id="payment-title">
        Check this payment
      </h2>
      <div className="checkout-row">
        <span>Customer</span>
        <strong>{customer.name}</strong>
      </div>
      <div className="checkout-row checkout-row--total">
        <span>Amount to pay</span>
        <strong>{formatCents(amountCents)}</strong>
      </div>
      <div className="checkout-row">
        <span>Method</span>
        <strong>{PAYMENT_METHODS[method]}</strong>
      </div>
      {day && day !== getDayAfter(0) && (
        <div className="checkout-row checkout-row--unpaid">
          <span>Older payment date</span>
          <strong>{day}</strong>
        </div>
      )}
      {reference.trim() && (
        <div className="checkout-row">
          <span>Reference</span>
          <strong>{reference.trim()}</strong>
        </div>
      )}
      {chooseBills ? (
        <div className="payment-bills">
          <table>
            <thead>
              <tr>
                <th>Bill</th>
                <th className="is-num">Pay now</th>
              </tr>
            </thead>
            <tbody>
              {chosenBills.map((bill) => (
                <tr key={bill.billId}>
                  <td>{bill.billId}</td>
                  <td className="is-num">{formatCents(bill.cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="checkout-row">
          <span>Bills</span>
          <strong>Oldest bills first</strong>
        </div>
      )}
      {changeRow}
      <p className="checkout-warning">
        A saved payment cannot be changed or cancelled in this app.
      </p>
      {errorText}
      <div className="checkout-actions">
        <button
          type="button"
          className="billing-btn billing-btn--secondary"
          // Enter pressed twice must not save without reading
          autoFocus
          onClick={() => {
            setError("");
            setStage("form");
          }}
          disabled={busy}
        >
          Back
        </button>
        <button
          type="submit"
          className="billing-btn billing-btn--success"
          disabled={busy}
        >
          {busy ? "Saving..." : "Save payment"}
        </button>
      </div>
    </form>
  );

  const renderUnknown = () => (
    <div key="unknown" className="billing checkout">
      <h2 className="checkout-title" id="payment-title">
        Was the payment saved?
      </h2>
      {errorText}
      <div className="checkout-actions">
        <button
          type="button"
          className="billing-btn billing-btn--secondary"
          onClick={handleClose}
          disabled={busy}
        >
          Close
        </button>
        <button
          type="button"
          className="billing-btn billing-btn--primary"
          onClick={handleCheck}
          disabled={busy}
        >
          {busy ? "Checking..." : "Check now"}
        </button>
      </div>
    </div>
  );

  const renderFound = () => {
    const sent = readPendingPayment(customerId);
    return (
      <div key="found" className="billing checkout">
        <h2 className="checkout-title" id="payment-title">
          Was the payment saved?
        </h2>
        {sent && (
          <p className="checkout-note">
            The payment that got no answer: {formatMoney(sent.amount)},{" "}
            {PAYMENT_METHODS[sent.paymentMethod] || sent.paymentMethod}.
          </p>
        )}
        {found.length === 0 ? (
          <p className="checkout-warning">
            No new payment was found for this customer. If the connection was
            slow, check again before you take the payment again.
          </p>
        ) : (
          <>
            <p className="checkout-warning">
              These new payments were found. If the payment is here, do not take
              it again.
            </p>
            <div className="payment-bills">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="is-num">Amount</th>
                    <th>Method</th>
                    <th>Bills</th>
                    <th>Received by</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {found.map((payment) => (
                    <tr key={payment.id}>
                      <td>{formatSriLankaTime(payment.paymentDate)}</td>
                      <td className="is-num">{formatMoney(payment.amount)}</td>
                      <td>
                        {PAYMENT_METHODS[payment.paymentMethod] ||
                          payment.paymentMethod}
                      </td>
                      <td>
                        {(payment.allocations ?? [])
                          .map((allocation) => allocation.billId)
                          .join(", ") || "-"}
                      </td>
                      <td>{payment.receivedBy?.firstName || "-"}</td>
                      <td>
                        <button
                          type="button"
                          className="billing-btn billing-btn--success billing-btn--sm"
                          disabled={busy}
                          onClick={() =>
                            showResult({
                              payment,
                              allocations: payment.allocations ?? [],
                              unallocatedCreditAdded:
                                payment.unallocatedCreditAmount,
                            })
                          }
                        >
                          This is it
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {errorText}
        <div className="checkout-actions">
          <button
            type="button"
            className="billing-btn billing-btn--secondary"
            onClick={handleCheck}
            disabled={busy}
          >
            {busy ? "Checking..." : "Check again"}
          </button>
          <button
            type="button"
            className="billing-btn billing-btn--primary"
            onClick={handleTryAgain}
            disabled={busy}
          >
            {found.length === 0 ? "Take payment again" : "It is not here"}
          </button>
        </div>
      </div>
    );
  };

  // Only amounts from the server's reply
  const renderDone = () => {
    const { payment, allocations, unallocatedCreditAdded, customerSummary } =
      result;
    return (
      <div key="done" className="billing checkout">
        <h2 className="checkout-title" id="payment-title">
          Payment saved
        </h2>
        <div className="checkout-row">
          <span>Customer</span>
          <strong>{payment.customer?.name}</strong>
        </div>
        <div className="checkout-row checkout-row--total">
          <span>
            {PAYMENT_METHODS[payment.paymentMethod] || payment.paymentMethod}{" "}
            payment {payment.id}
          </span>
          <strong>{formatMoney(payment.amount)}</strong>
        </div>
        {Number(unallocatedCreditAdded) > 0 && (
          <p className="checkout-error" role="alert">
            {formatMoney(unallocatedCreditAdded)} of this payment was more than
            the debt and was added to the customer&apos;s savings. Please tell an
            admin.
          </p>
        )}
        {allocations.length > 0 && (
          <div className="payment-bills">
            <table>
              <thead>
                <tr>
                  <th>Bill</th>
                  <th className="is-num">Paid now</th>
                  <th className="is-num">Remaining</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {allocations.map((allocation) => (
                  <tr key={allocation.id}>
                    <td>{allocation.billId}</td>
                    <td className="is-num">{formatMoney(allocation.amount)}</td>
                    <td className="is-num">
                      {formatMoney(allocation.billRemainingAmount)}
                    </td>
                    <td>
                      {BILL_STATUS_LABELS[allocation.billPaymentStatus] ||
                        allocation.billPaymentStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {customerSummary && (
          <div className="checkout-row">
            <span>Debt now</span>
            <strong>{formatMoney(customerSummary.outstandingDebt)}</strong>
          </div>
        )}
        {changeRow}
        <div className="checkout-actions">
          <button
            type="button"
            className="billing-btn billing-btn--primary"
            autoFocus
            onClick={handleClose}
          >
            Done
          </button>
        </div>
      </div>
    );
  };

  const stages = {
    form: renderForm,
    confirm: renderConfirm,
    unknown: renderUnknown,
    found: renderFound,
    done: renderDone,
  };

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      aria-labelledby="payment-title"
      // A click outside must not lose what was typed
      onClose={(event, reason) => {
        if (reason !== "backdropClick") handleClose();
      }}
    >
      {stages[stage]()}
    </Dialog>
  );
}

export default PaymentWindow;
