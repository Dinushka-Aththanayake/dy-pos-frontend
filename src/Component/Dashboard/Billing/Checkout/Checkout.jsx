/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@mui/material";
import "../Billing.css";
import "./Checkout.css";
import CreditApproval from "./CreditApproval";
import { formatMoney, getJson, isAdmin, parseMoney } from "../../../../posApi";
import {
  PAYMENT_METHODS,
  buildFinalizeBody,
  fromCents,
  getDayAfter,
  isCreditLimitError,
  toCents,
} from "../../../../billHelpers";

const CREDIT_CHECK_DELAY_MS = 300;

const PAY_MODES = {
  FULL: "Pay in full",
  PART: "Part payment",
  LATER: "Pay later",
};

const formatCents = (cents) => formatMoney(fromCents(cents));

// Payment for a bill with a customer. The bill itself is saved by Billing.
function Checkout({
  customerId,
  customerName,
  billCents,
  dueDay,
  onDueDayChange,
  onSaveBill,
  onFinalize,
  onCheckAgain,
  onDone,
  print,
  onClose,
}) {
  const [customer, setCustomer] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [useSavings, setUseSavings] = useState(false);
  const [savingsText, setSavingsText] = useState("");
  const [mode, setMode] = useState("FULL");
  // null follows the amount to pay until staff type something else
  const [receivedText, setReceivedText] = useState(null);
  const [partText, setPartText] = useState("");
  const [method, setMethod] = useState("CASH");
  const [reference, setReference] = useState("");

  const [creditWarning, setCreditWarning] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Locks at once; the disabled buttons only appear after the next redraw
  const busyRef = useRef(false);
  // The connection failed during finalize, so only a check is allowed
  const [unknown, setUnknown] = useState(false);
  // Credit limit details from the server, with the request to approve
  const [approval, setApproval] = useState(null);
  const [approvalError, setApprovalError] = useState("");
  // The bill cannot change behind this window, so one save is enough
  const savedBillRef = useRef(null);
  const amountRef = useRef(null);

  // Savings and debt can change on another computer, so load them now
  useEffect(() => {
    const controller = new AbortController();
    setLoadError("");
    getJson(`/customers/summary?customerId=${customerId}`, {
      signal: controller.signal,
    })
      .then(setCustomer)
      .catch((err) => {
        if (!controller.signal.aborted) setLoadError(err.message);
      });
    return () => controller.abort();
  }, [customerId, reloadKey]);

  /* Amounts ---------------------------------------------------------- */

  const maxSavingsCents = Math.min(toCents(customer?.creditBalance), billCents);
  const savingsValue = useSavings ? parseMoney(savingsText) : null;
  const savingsCents = toCents(savingsValue);
  const toPayCents = billCents - savingsCents;

  const receivedValue = parseMoney(
    receivedText ?? fromCents(toPayCents).toFixed(2)
  );
  const receivedCents = toCents(receivedValue);
  const partCents = toCents(parseMoney(partText));

  // Money kept for this bill. Change is given back, so it is never sent.
  let keptCents = 0;
  if (toPayCents > 0 && mode === "FULL") keptCents = toPayCents;
  if (toPayCents > 0 && mode === "PART") keptCents = partCents;
  const unpaidCents = Math.max(0, toPayCents - keptCents);
  const changeCents =
    toPayCents > 0 && mode === "FULL"
      ? Math.max(0, receivedCents - toPayCents)
      : 0;

  const today = getDayAfter(0);
  const shownDueDay =
    dueDay || (customer ? getDayAfter(customer.creditPeriodDays) : "");

  const findProblem = () => {
    if (useSavings) {
      if (savingsValue == null || savingsCents <= 0) {
        return "Enter the savings to use, or untick Use savings.";
      }
      if (savingsCents > maxSavingsCents) {
        return `Savings cannot be more than ${formatCents(maxSavingsCents)}.`;
      }
    }
    if (toPayCents > 0 && mode === "FULL") {
      if (receivedValue == null) return "Enter the money received.";
      if (receivedCents < toPayCents) {
        return "The money received is less than the amount to pay. Choose Part payment to leave the rest unpaid.";
      }
    }
    if (toPayCents > 0 && mode === "PART") {
      if (partCents <= 0) return "Enter the amount paid now.";
      if (partCents >= toPayCents) {
        return "This pays the whole bill. Choose Pay in full.";
      }
    }
    if (unpaidCents > 0 && (!shownDueDay || shownDueDay < today)) {
      return "Choose a due date that is today or later.";
    }
    return "";
  };

  // Early warning only; finalize makes the real check
  const ready = Boolean(customer);
  const checkedDebtCents = ready && !findProblem() ? unpaidCents : 0;
  useEffect(() => {
    setCreditWarning("");
    if (checkedDebtCents <= 0) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      getJson(
        `/customers/creditCheck?customerId=${customerId}` +
          `&additionalDebt=${fromCents(checkedDebtCents)}`,
        { signal: controller.signal }
      )
        .then((check) => {
          if (check.withinLimit) return;
          setCreditWarning(
            `Over the credit limit by ${formatMoney(check.exceededBy)}. ` +
              "An admin must approve this bill."
          );
        })
        .catch(() => {});
    }, CREDIT_CHECK_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [customerId, checkedDebtCents]);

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

  const showUnknown = (err) => {
    setApproval(null);
    setUnknown(true);
    setError(err.message);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const problem = findProblem();
    setError(problem);
    if (problem) return;

    runOnce(async () => {
      let body;
      try {
        if (!savedBillRef.current) savedBillRef.current = await onSaveBill();
        body = buildFinalizeBody({
          billId: savedBillRef.current.id,
          billCents,
          savingsCents,
          keptCents,
          method,
          reference,
          dueDay: shownDueDay,
        });
        const result = await onFinalize(body);
        await onDone(result, fromCents(changeCents));
      } catch (err) {
        if (isCreditLimitError(err)) {
          setApprovalError("");
          setApproval({ details: err.data.details, body });
        } else if (err.unknown) {
          showUnknown(err);
        } else {
          setError(err.message);
        }
      }
    });
  };

  // login is only given by a worker. It is used for this one request.
  const handleApprove = (login) =>
    runOnce(async () => {
      setApprovalError("");
      try {
        const result = await onFinalize({
          ...approval.body,
          overrideCreditLimit: true,
          ...login,
        });
        await onDone(result, fromCents(changeCents));
      } catch (err) {
        if (err.unknown) showUnknown(err);
        else if (err.status === 403) {
          setApprovalError(
            `${err.message}. The admin username or password is not correct.`
          );
        } else setApprovalError(err.message);
      }
    });

  const handleCheckAgain = () =>
    runOnce(async () => {
      try {
        const completed = await onCheckAgain(fromCents(changeCents));
        if (completed) return;
        setUnknown(false);
        setError("The bill was not completed. You can try again.");
      } catch (err) {
        setError(err.message);
      }
    });

  const handleUseSavings = (e) => {
    setUseSavings(e.target.checked);
    setSavingsText(
      e.target.checked ? fromCents(maxSavingsCents).toFixed(2) : ""
    );
    setError("");
  };

  const handleMode = (newMode) => {
    setMode(newMode);
    setError("");
    if (newMode === "PART") setTimeout(() => amountRef.current?.focus());
  };

  // Enter still held down from the Billing screen must not complete the sale
  const ignoreHeldEnter = (e) => {
    if (e.key === "Enter" && e.repeat) e.preventDefault();
  };

  const label = print ? "Complete & Print" : "Complete";

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      aria-labelledby="checkout-title"
      // A click outside must not lose what was typed
      onClose={(event, reason) => {
        if (reason !== "backdropClick" && !busy) onClose();
      }}
    >
      {approval ? (
        <CreditApproval
          details={approval.details}
          admin={isAdmin()}
          busy={busy}
          error={approvalError}
          onApprove={handleApprove}
          onBack={() => setApproval(null)}
        />
      ) : (
        <form
          className="billing checkout"
          onSubmit={handleSubmit}
          onKeyDown={ignoreHeldEnter}
          noValidate
        >
          <h2 className="checkout-title" id="checkout-title">
            Checkout - {customerName}
          </h2>
          <div className="checkout-row checkout-row--total">
            <span>Bill total</span>
            <strong>{formatCents(billCents)}</strong>
          </div>

          {!ready ? (
            <div className="checkout-message" role={loadError ? "alert" : "status"}>
              {loadError || "Loading customer..."}
              {loadError && (
                <button
                  type="button"
                  className="billing-btn billing-btn--secondary billing-btn--sm"
                  onClick={() => setReloadKey((key) => key + 1)}
                >
                  Try again
                </button>
              )}
            </div>
          ) : (
            <fieldset className="checkout-fields" disabled={busy || unknown}>
              {maxSavingsCents > 0 && (
                <div className="checkout-row">
                  <label className="checkout-choice">
                    <input
                      type="checkbox"
                      checked={useSavings}
                      onChange={handleUseSavings}
                    />
                    Use savings ({formatMoney(customer.creditBalance)} available)
                  </label>
                  {useSavings && (
                    <input
                      type="text"
                      inputMode="decimal"
                      className="billing-input checkout-amount"
                      aria-label="Savings to use"
                      value={savingsText}
                      onChange={(e) => {
                        setSavingsText(e.target.value);
                        setError("");
                      }}
                    />
                  )}
                </div>
              )}

              {useSavings && (
                <div className="checkout-row">
                  <span>To pay</span>
                  <strong>{formatCents(toPayCents)}</strong>
                </div>
              )}

              {toPayCents > 0 && (
                <>
                  <div
                    className="checkout-modes"
                    role="radiogroup"
                    aria-label="Payment"
                  >
                    {Object.entries(PAY_MODES).map(([value, text]) => (
                      <label key={value} className="checkout-choice">
                        <input
                          type="radio"
                          name="checkout-mode"
                          value={value}
                          checked={mode === value}
                          onChange={() => handleMode(value)}
                        />
                        {text}
                      </label>
                    ))}
                  </div>

                  {mode === "FULL" && (
                    <div className="checkout-row">
                      <label htmlFor="checkout-received">Money received</label>
                      <input
                        id="checkout-received"
                        type="text"
                        inputMode="decimal"
                        className="billing-input checkout-amount"
                        autoFocus
                        onFocus={(e) => e.target.select()}
                        value={receivedText ?? fromCents(toPayCents).toFixed(2)}
                        onChange={(e) => {
                          setReceivedText(e.target.value);
                          setError("");
                        }}
                      />
                    </div>
                  )}
                  {mode === "PART" && (
                    <div className="checkout-row">
                      <label htmlFor="checkout-part">Paid now</label>
                      <input
                        id="checkout-part"
                        ref={amountRef}
                        type="text"
                        inputMode="decimal"
                        className="billing-input checkout-amount"
                        value={partText}
                        onChange={(e) => {
                          setPartText(e.target.value);
                          setError("");
                        }}
                      />
                    </div>
                  )}

                  {mode !== "LATER" && (
                    <div className="checkout-pair">
                      <div className="billing-field">
                        <label className="billing-label" htmlFor="checkout-method">
                          Method
                        </label>
                        <select
                          id="checkout-method"
                          className="billing-input"
                          value={method}
                          onChange={(e) => setMethod(e.target.value)}
                        >
                          {Object.entries(PAYMENT_METHODS).map(([value, text]) => (
                            <option key={value} value={value}>
                              {text}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="billing-field">
                        <label className="billing-label" htmlFor="checkout-reference">
                          Reference (optional)
                        </label>
                        <input
                          id="checkout-reference"
                          type="text"
                          className="billing-input"
                          maxLength={100}
                          value={reference}
                          onChange={(e) => setReference(e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}

              {changeCents > 0 && (
                <div className="checkout-row checkout-row--change">
                  <span>Change to give</span>
                  <strong>{formatCents(changeCents)}</strong>
                </div>
              )}

              {unpaidCents > 0 && (
                <>
                  <div className="checkout-row checkout-row--unpaid">
                    <span>Remaining</span>
                    <strong>{formatCents(unpaidCents)}</strong>
                  </div>
                  <div className="checkout-row">
                    <label htmlFor="checkout-due">Due date</label>
                    <input
                      id="checkout-due"
                      type="date"
                      className="billing-input checkout-amount"
                      min={today}
                      value={shownDueDay}
                      onChange={(e) => {
                        onDueDayChange(e.target.value);
                        setError("");
                      }}
                    />
                  </div>
                </>
              )}

              {creditWarning && (
                <p className="checkout-warning" role="status">
                  {creditWarning}
                </p>
              )}
            </fieldset>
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
              onClick={onClose}
              disabled={busy}
            >
              Back
            </button>
            {unknown ? (
              <button
                type="button"
                className="billing-btn billing-btn--primary"
                onClick={handleCheckAgain}
                disabled={busy}
              >
                {busy ? "Checking..." : "Check again"}
              </button>
            ) : (
              <button
                type="submit"
                className="billing-btn billing-btn--success"
                disabled={busy || !ready}
              >
                {busy ? "Saving..." : label}
              </button>
            )}
          </div>
        </form>
      )}
    </Dialog>
  );
}

export default Checkout;
