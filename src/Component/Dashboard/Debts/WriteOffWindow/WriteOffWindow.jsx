/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { useCallback, useEffect, useState } from "react";
import { Dialog } from "@mui/material";
import "../../Billing/Billing.css";
import "../../Billing/Checkout/Checkout.css";
import "../PaymentWindow/PaymentWindow.css";
import { CheckStep, ConfirmStep, SaveError } from "../../SaveSteps/SaveSteps";
import { formatMoney, parseMoney } from "../../../../posApi";
import {
  BILL_STATUS_LABELS,
  fromCents,
  loadBill,
  toCents,
} from "../../../../billHelpers";
import { ignoreHeldEnter, useSafeSave } from "../../../../safeSave";

const MIN_REASON = 3;

const formatCents = (cents) => formatMoney(fromCents(cents));

// Removes all or part of the unpaid money of a bill. Only for admins. onClose
// gets true when the page behind must load again.
function WriteOffWindow({ billId, onClose }) {
  const [bill, setBill] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [amountText, setAmountText] = useState("");
  const [reason, setReason] = useState("");

  const load = useCallback(() => {
    setLoadError("");
    return loadBill(billId)
      .then(setBill)
      .catch((err) => {
        setBill(null);
        setLoadError(err.message);
      });
  }, [billId]);

  useEffect(() => {
    load();
  }, [load]);

  const remainingCents = toCents(bill?.remainingAmount);
  const amountCents = toCents(parseMoney(amountText));

  const saver = useSafeSave({
    keyName: `writeOff-${billId}`,
    path: "/bills/writeOff",
    name: "write-off",
    prepare: async () => {
      const latest = await loadBill(billId);
      if (toCents(latest.remainingAmount) !== remainingCents) {
        return {
          problem:
            "The unpaid money of this bill changed a moment ago. Please check " +
            "the amount and try again.",
        };
      }
      return {
        body: {
          billId,
          // Always sent, so the server never writes off more than was agreed
          amount: fromCents(amountCents),
          reason: reason.trim(),
        },
        note: {
          writtenOffCents: toCents(latest.writtenOffAmount),
          text: `${formatCents(amountCents)}, ${reason.trim()}.`,
        },
      };
    },
    // The bill shows only the total written off, so compare it with before
    findSaved: async (note) => {
      const latest = await loadBill(billId);
      return toCents(latest.writtenOffAmount) > (note?.writtenOffCents ?? 0)
        ? [{ ...latest, writtenOffBeforeCents: note?.writtenOffCents ?? 0 }]
        : [];
    },
    reload: load,
  });
  const { stage, busy, setError } = saver;

  const findProblem = () => {
    if (!(amountCents > 0)) return "Enter the amount to write off, more than 0.";
    if (amountCents > remainingCents) {
      return `The amount cannot be more than ${formatCents(remainingCents)}.`;
    }
    return reason.trim().length < MIN_REASON
      ? `Enter the reason, at least ${MIN_REASON} letters.`
      : "";
  };

  const handleContinue = (e) => {
    e.preventDefault();
    const problem = findProblem();
    setError(problem);
    if (!problem) saver.showConfirm();
  };

  const handleClose = () => {
    if (!busy) onClose(saver.hasChanged());
  };

  const renderForm = () => (
    <form
      className="billing checkout"
      onSubmit={handleContinue}
      onKeyDown={ignoreHeldEnter}
      noValidate
    >
      <h2 className="checkout-title" id="save-title">
        Write off - Bill {billId}
      </h2>
      {!bill ? (
        <div className="checkout-message" role={loadError ? "alert" : "status"}>
          {loadError || "Loading bill..."}
          {loadError && (
            <button
              type="button"
              className="billing-btn billing-btn--secondary billing-btn--sm"
              onClick={load}
            >
              Try again
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="checkout-row">
            <span>Customer</span>
            <strong>{bill.customer?.name || bill.customerName || "Walk-in"}</strong>
          </div>
          <div className="checkout-row checkout-row--total">
            <span>Unpaid now</span>
            <strong>{formatMoney(bill.remainingAmount)}</strong>
          </div>
          {remainingCents === 0 ? (
            <p className="checkout-note">This bill has nothing left to write off.</p>
          ) : (
            <fieldset className="checkout-fields" disabled={busy}>
              <div className="checkout-row">
                <label htmlFor="writeoff-amount">Amount to write off</label>
                <div className="payment-amount">
                  <button
                    type="button"
                    className="billing-btn billing-btn--secondary billing-btn--sm"
                    onClick={() => {
                      setAmountText(fromCents(remainingCents).toFixed(2));
                      setError("");
                    }}
                  >
                    Full amount
                  </button>
                  <input
                    id="writeoff-amount"
                    type="text"
                    inputMode="decimal"
                    className="billing-input checkout-amount"
                    value={amountText}
                    onChange={(e) => {
                      setAmountText(e.target.value);
                      setError("");
                    }}
                  />
                </div>
              </div>
              <div className="billing-field">
                <label className="billing-label" htmlFor="writeoff-reason">
                  Reason
                </label>
                <input
                  id="writeoff-reason"
                  type="text"
                  className="billing-input"
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setError("");
                  }}
                />
              </div>
              <p className="checkout-note">
                Use this only for money that will never be paid. The customer will
                no longer owe this amount.
              </p>
            </fieldset>
          )}
        </>
      )}
      <SaveError saver={saver} />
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
          disabled={busy || remainingCents === 0}
        >
          Continue
        </button>
      </div>
    </form>
  );

  const renderConfirm = () => (
    <ConfirmStep
      saver={saver}
      title={`Check this write-off - Bill ${billId}`}
      saveText="Write off"
      warning="The customer will no longer owe this amount. It cannot be undone in this app."
    >
      <div className="checkout-row checkout-row--total">
        <span>Amount to write off</span>
        <strong>{formatCents(amountCents)}</strong>
      </div>
      <div className="checkout-row">
        <span>Still unpaid after this</span>
        <strong>{formatCents(remainingCents - amountCents)}</strong>
      </div>
      <div className="checkout-row">
        <span>Reason</span>
        <strong>{reason.trim()}</strong>
      </div>
    </ConfirmStep>
  );

  const renderCheck = () => (
    <CheckStep
      saver={saver}
      name="write-off"
      sentText={saver.getNote()?.text}
      renderRecord={(latest) =>
        `Bill ${latest.id}: ${formatMoney(latest.writtenOffAmount)} written off now, ` +
        `${formatCents(latest.writtenOffBeforeCents)} before.`
      }
      toResult={(latest) => ({ bill: latest })}
      onClose={handleClose}
    />
  );

  // Only amounts from the server's reply
  const renderDone = () => {
    const { writeOff, bill: saved } = saver.result;
    return (
      <div className="billing checkout">
        <h2 className="checkout-title" id="save-title">
          Write-off saved
        </h2>
        {writeOff && (
          <div className="checkout-row checkout-row--total">
            <span>Written off now</span>
            <strong>{formatMoney(writeOff.amount)}</strong>
          </div>
        )}
        <div className="checkout-row">
          <span>Written off on this bill in total</span>
          <strong>{formatMoney(saved.writtenOffAmount)}</strong>
        </div>
        <div className="checkout-row">
          <span>
            Bill {saved.id}:{" "}
            {BILL_STATUS_LABELS[saved.paymentStatus] || saved.paymentStatus}, remaining
          </span>
          <strong>{formatMoney(saved.remainingAmount)}</strong>
        </div>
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
    unknown: renderCheck,
    found: renderCheck,
    done: renderDone,
  };

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      aria-labelledby="save-title"
      // A click outside must not lose what was typed
      onClose={(event, closeReason) => {
        if (closeReason !== "backdropClick") handleClose();
      }}
    >
      {stages[stage]()}
    </Dialog>
  );
}

export default WriteOffWindow;
