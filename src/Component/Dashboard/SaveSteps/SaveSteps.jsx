/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import "../Billing/Billing.css";
import "../Billing/Checkout/Checkout.css";
import "../Debts/PaymentWindow/PaymentWindow.css";
import { ignoreHeldEnter } from "../../../safeSave";

// The steps after the form, the same for returns, goods received and
// write-offs. saver: the result of useSafeSave.

export function SaveError({ saver }) {
  return (
    saver.error && (
      <p className="checkout-error" role="alert">
        {saver.error}
      </p>
    )
  );
}

export function ConfirmStep({ saver, title, warning, saveText, children }) {
  return (
    <form
      className="billing checkout"
      onSubmit={(e) => {
        e.preventDefault();
        saver.save();
      }}
      onKeyDown={ignoreHeldEnter}
      noValidate
    >
      <h2 className="checkout-title" id="save-title">
        {title}
      </h2>
      {children}
      <p className="checkout-warning">{warning}</p>
      <SaveError saver={saver} />
      <div className="checkout-actions">
        <button
          type="button"
          className="billing-btn billing-btn--secondary"
          // Enter pressed twice must not save without reading
          autoFocus
          onClick={saver.showForm}
          disabled={saver.busy}
        >
          Back
        </button>
        <button
          type="submit"
          className="billing-btn billing-btn--success"
          disabled={saver.busy}
        >
          {saver.busy ? "Saving..." : saveText}
        </button>
      </div>
    </form>
  );
}

// name: such as "return". renderRecord: one line about a record that was found.
// toResult: turns that record into the same shape as the reply after saving.
export function CheckStep({ saver, name, sentText, renderRecord, toResult, onClose }) {
  const { stage, busy, found } = saver;
  const checked = stage === "found";
  return (
    <div className="billing checkout">
      <h2 className="checkout-title" id="save-title">
        Was the {name} saved?
      </h2>
      {sentText && (
        <p className="checkout-note">
          The {name} that got no answer: {sentText}
        </p>
      )}
      {checked && (
        <p className="checkout-warning">
          {found.length === 0
            ? `No new ${name} was found. If the connection was slow, check again before you save it again.`
            : `This was found on the server. If it is the same ${name}, do not save it again.`}
        </p>
      )}
      {checked &&
        found.map((record) => (
          <div key={record.id} className="checkout-row">
            <span>{renderRecord(record)}</span>
            <button
              type="button"
              className="billing-btn billing-btn--success billing-btn--sm"
              disabled={busy}
              onClick={() => saver.accept(toResult(record))}
            >
              This is it
            </button>
          </div>
        ))}
      <SaveError saver={saver} />
      <div className="checkout-actions">
        <button
          type="button"
          className="billing-btn billing-btn--secondary"
          onClick={onClose}
          disabled={busy}
        >
          Close
        </button>
        <button
          type="button"
          className={`billing-btn billing-btn--${checked ? "secondary" : "primary"}`}
          onClick={saver.check}
          disabled={busy}
        >
          {busy ? "Checking..." : checked ? "Check again" : "Check now"}
        </button>
        {checked && (
          <button
            type="button"
            className="billing-btn billing-btn--primary"
            onClick={saver.tryAgain}
            disabled={busy}
          >
            {found.length === 0 ? "Enter it again" : "It is not here"}
          </button>
        )}
      </div>
    </div>
  );
}
