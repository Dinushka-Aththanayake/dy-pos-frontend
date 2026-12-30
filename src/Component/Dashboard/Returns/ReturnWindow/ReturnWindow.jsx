/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { useCallback, useEffect, useState } from "react";
import { Dialog } from "@mui/material";
import "../../Billing/Billing.css";
import "../../Billing/Checkout/Checkout.css";
import "../../Debts/PaymentWindow/PaymentWindow.css";
import "./ReturnWindow.css";
import { CheckStep, ConfirmStep, SaveError } from "../../SaveSteps/SaveSteps";
import { formatMoney } from "../../../../posApi";
import { BILL_STATUS_LABELS, fromCents, toCents } from "../../../../billHelpers";
import { formatSriLankaTime } from "../../../../paymentHelpers";
import { getLastId, ignoreHeldEnter, useSafeSave } from "../../../../safeSave";
import {
  buildReturnBody,
  getReturnMark,
  loadBillWithReturns,
  loadReturns,
  readReturnLines,
} from "../../../../returnHelpers";

const formatCents = (cents) => formatMoney(fromCents(cents));

const listItems = (items) =>
  items.map((item) => `${item.name} x ${item.quantity}`).join(", ");

// Takes back products of one completed bill. onClose gets true when the page
// behind must load again.
function ReturnWindow({ billId, onClose }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [quantities, setQuantities] = useState({});
  const [reason, setReason] = useState("");

  const load = useCallback(() => {
    setLoadError("");
    return loadBillWithReturns(billId)
      .then(setData)
      .catch((err) => {
        setData(null);
        setLoadError(err.message);
      });
  }, [billId]);

  useEffect(() => {
    load();
  }, [load]);

  const bill = data?.bill;
  const lines = data ? readReturnLines(data, quantities) : [];
  const chosen = lines.filter((line) => line.chosen);
  const canReturn = lines.some((line) => line.returnable > 0);

  const totalCents = chosen.reduce((sum, line) => sum + line.valueCents, 0);
  const debtCents = toCents(bill?.remainingAmount);
  const offDebtCents = Math.min(totalCents, debtCents);
  const giveBackCents = totalCents - offDebtCents;

  const saver = useSafeSave({
    keyName: `return-${billId}`,
    path: "/returns/create",
    name: "return",
    prepare: async () => {
      const latest = await loadBillWithReturns(billId);
      if (getReturnMark(latest) !== getReturnMark(data)) {
        return {
          problem:
            "This bill was changed a moment ago. Please check the quantities " +
            "and amounts and try again.",
        };
      }
      return {
        body: buildReturnBody({ billId, reason, lines: chosen }),
        note: {
          lastId: getLastId(latest.returns),
          text: `${listItems(chosen)}, ${formatCents(totalCents)}.`,
        },
      };
    },
    findSaved: async (note) =>
      (await loadReturns(billId)).filter((record) => record.id > (note?.lastId ?? 0)),
    reload: load,
  });
  const { stage, busy, setError } = saver;

  const findProblem = () => {
    if (chosen.length === 0) return "Enter the quantity of at least one item.";
    for (const line of chosen) {
      if (line.quantity == null) {
        return `${line.name}: the quantity must be a whole number, 1 or more.`;
      }
      if (line.quantity > line.returnable) {
        return `${line.name}: only ${line.returnable} can still be returned.`;
      }
    }
    return reason.trim() ? "" : "Enter the reason for the return.";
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
        Return items - Bill {billId}
      </h2>
      {!data ? (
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
          <dl className="payment-facts">
            <div>
              <dt>Customer</dt>
              <dd>{bill.customer?.name || bill.customerName || "Walk-in"}</dd>
            </div>
            <div>
              <dt>Bill total</dt>
              <dd>{formatMoney(bill.totalAmount)}</dd>
            </div>
            <div>
              <dt>Unpaid now</dt>
              <dd>{formatMoney(bill.remainingAmount)}</dd>
            </div>
          </dl>
          {!canReturn ? (
            <p className="checkout-note">
              {lines.length === 0
                ? "This bill has no products. Services cannot be returned."
                : "All products of this bill are already returned."}
            </p>
          ) : (
            <fieldset className="checkout-fields" disabled={busy}>
              <div className="payment-bills return-items">
                <table>
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th className="is-num">Price</th>
                      <th className="is-num">Sold</th>
                      <th className="is-num">Returned</th>
                      <th className="is-num">Can return</th>
                      <th className="is-num">Return now</th>
                      <th className="is-num">Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line) => (
                      <tr key={line.itemId}>
                        <td>{line.name}</td>
                        <td className="is-num">{formatMoney(line.unitPrice)}</td>
                        <td className="is-num">{line.sold}</td>
                        <td className="is-num">{line.returnedBefore}</td>
                        <td className="is-num">{line.returnable}</td>
                        <td className="is-num">
                          {line.returnable > 0 && (
                            <input
                              type="text"
                              inputMode="numeric"
                              className="billing-input return-quantity"
                              aria-label={`Quantity of ${line.name} to return`}
                              value={line.quantityText}
                              onChange={(e) => {
                                setQuantities({
                                  ...quantities,
                                  [line.itemId]: e.target.value,
                                });
                                setError("");
                              }}
                            />
                          )}
                        </td>
                        <td className="is-num">
                          {line.chosen && formatCents(line.valueCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="billing-field">
                <label className="billing-label" htmlFor="return-reason">
                  Reason
                </label>
                <input
                  id="return-reason"
                  type="text"
                  className="billing-input"
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setError("");
                  }}
                />
              </div>
              <div className="checkout-row">
                <span>Value of the returned items</span>
                <strong>{formatCents(totalCents)}</strong>
              </div>
              {debtCents > 0 && (
                <div className="checkout-row">
                  <span>Taken off the unpaid money first</span>
                  <strong>{formatCents(offDebtCents)}</strong>
                </div>
              )}
              <div className="checkout-row checkout-row--total">
                <span>Money to give back</span>
                <strong>{formatCents(giveBackCents)}</strong>
              </div>
              <p className="checkout-note">
                The value is the exact price on the bill, less its discount.
                Returned items go back to stock.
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
          disabled={busy || !canReturn}
        >
          Continue
        </button>
      </div>
    </form>
  );

  const renderConfirm = () => (
    <ConfirmStep
      saver={saver}
      title={`Check this return - Bill ${billId}`}
      saveText="Save return"
      warning={
        "A saved return cannot be changed or cancelled in this app." +
        (giveBackCents > 0 ? " Give no money back before it is saved." : "")
      }
    >
      <div className="payment-bills">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th className="is-num">Quantity</th>
              <th className="is-num">Value</th>
            </tr>
          </thead>
          <tbody>
            {chosen.map((line) => (
              <tr key={line.itemId}>
                <td>{line.name}</td>
                <td className="is-num">{line.quantity}</td>
                <td className="is-num">{formatCents(line.valueCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="checkout-row">
        <span>Reason</span>
        <strong>{reason.trim()}</strong>
      </div>
      <div className="checkout-row">
        <span>Value of the returned items</span>
        <strong>{formatCents(totalCents)}</strong>
      </div>
      <div className="checkout-row">
        <span>Taken off the unpaid money</span>
        <strong>{formatCents(offDebtCents)}</strong>
      </div>
      <div className="checkout-row checkout-row--total">
        <span>Money to give back</span>
        <strong>{formatCents(giveBackCents)}</strong>
      </div>
    </ConfirmStep>
  );

  const renderCheck = () => (
    <CheckStep
      saver={saver}
      name="return"
      sentText={saver.getNote()?.text}
      renderRecord={(record) =>
        `${formatSriLankaTime(record.created)}: ` +
        `${listItems(
          (record.items ?? []).map((item) => ({
            name: item.product?.name,
            quantity: item.quantity,
          }))
        )}, ${formatMoney(record.totalReturnAmount)}, ` +
        `by ${record.processedBy?.firstName || "-"}`
      }
      toResult={(record) => ({ customerReturn: record, billSummary: record.bill })}
      onClose={handleClose}
    />
  );

  // Only amounts from the server's reply
  const renderDone = () => {
    const { customerReturn, billSummary } = saver.result;
    const cash = Number(customerReturn.cashRefunded);
    return (
      <div className="billing checkout">
        <h2 className="checkout-title" id="save-title">
          Return saved
        </h2>
        <div className="checkout-row">
          <span>Return {customerReturn.id}, value</span>
          <strong>{formatMoney(customerReturn.totalReturnAmount)}</strong>
        </div>
        <div className="checkout-row">
          <span>Taken off the unpaid money</span>
          <strong>{formatMoney(customerReturn.appliedToBillDebt)}</strong>
        </div>
        <div className="checkout-row checkout-row--total">
          <span>{cash > 0 ? "Give this money back" : "No money to give back"}</span>
          <strong>{formatMoney(cash)}</strong>
        </div>
        {billSummary && (
          <div className="checkout-row">
            <span>
              Bill {billSummary.id}:{" "}
              {BILL_STATUS_LABELS[billSummary.paymentStatus] ||
                billSummary.paymentStatus}
              , remaining
            </span>
            <strong>{formatMoney(billSummary.remainingAmount)}</strong>
          </div>
        )}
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
      maxWidth={stage === "form" ? "xl" : "sm"}
      aria-labelledby="save-title"
      // A click outside must not lose what was typed
      onClose={(event, reasonText) => {
        if (reasonText !== "backdropClick") handleClose();
      }}
    >
      {stages[stage]()}
    </Dialog>
  );
}

export default ReturnWindow;
