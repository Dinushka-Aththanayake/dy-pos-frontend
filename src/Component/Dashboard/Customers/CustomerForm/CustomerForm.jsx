/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { useRef, useState } from "react";
import { Dialog } from "@mui/material";
import "../Customers.css";
import { isAdmin, parseMoney, parseWholeNumber, postJson } from "../../../../posApi";

const DEFAULT_CREDIT_PERIOD = "14";
// These can be cleared, so empty text is sent as null
const CLEARABLE_FIELDS = ["address", "numPlate", "notes"];

const toFormValues = (customer) => ({
  name: customer?.name ?? "",
  telephone: customer?.telephone ?? "",
  type: customer?.type ?? "RETAIL",
  address: customer?.address ?? "",
  numPlate: customer?.numPlate ?? "",
  creditPeriodDays: String(customer?.creditPeriodDays ?? DEFAULT_CREDIT_PERIOD),
  creditLimit: customer?.creditLimit == null ? "" : String(customer.creditLimit),
  notes: customer?.notes ?? "",
});

const validate = (values) => {
  const errors = {};
  const telephone = values.telephone.trim();
  if (!values.name.trim()) errors.name = "Enter the customer name.";
  if (telephone.length < 7 || telephone.length > 20) {
    errors.telephone = "Enter a telephone number with 7 to 20 characters.";
  }
  if (parseWholeNumber(values.creditPeriodDays) == null) {
    errors.creditPeriodDays = "Enter a whole number of days, 0 or more.";
  }
  if (parseMoney(values.creditLimit) === undefined) {
    errors.creditLimit = "Enter an amount like 5000 or 5000.50, or leave it empty.";
  }
  return errors;
};

const toApiValue = (field, text) => {
  if (field === "creditLimit") return parseMoney(text);
  if (field === "creditPeriodDays") return parseWholeNumber(text);
  const trimmed = text.trim();
  return CLEARABLE_FIELDS.includes(field) && trimmed === "" ? null : trimmed;
};

// Only the fields the user really changed
const getChanges = (initial, values) => {
  const changes = {};
  Object.keys(values).forEach((field) => {
    const value = toApiValue(field, values[field]);
    if (value !== toApiValue(field, initial[field])) changes[field] = value;
  });
  return changes;
};

// customer = null adds a new customer, otherwise it edits that customer.
// newValues: what is already known about a new customer.
// phoneLocked: the phone number belongs to a job card and must stay the same
function CustomerForm({ customer, newValues, phoneLocked, onClose, onSaved }) {
  const admin = isAdmin();
  const isNew = !customer;
  const [initial] = useState(() => toFormValues(customer ?? newValues));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  // Locks at once; the disabled button only appears after the next redraw
  const savingRef = useRef(false);

  const changes = getChanges(initial, values);
  const hasChanges = Object.keys(changes).length > 0;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setValues((prev) => ({
      ...prev,
      [name]: name === "numPlate" ? value.toUpperCase() : value,
    }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (savingRef.current) return;
    const found = validate(values);
    setErrors(found);
    setSaveError("");
    if (Object.keys(found).length > 0) return;

    savingRef.current = true;
    setSaving(true);
    try {
      let saved;
      if (isNew) {
        const body = {};
        Object.keys(values).forEach((field) => {
          body[field] = toApiValue(field, values[field]);
        });
        // Only an admin sets the credit period; the server uses its default
        if (!admin) delete body.creditPeriodDays;
        saved = await postJson("/customers/create", body);
      } else {
        saved = await postJson("/customers/update", { id: customer.id, ...changes });
      }
      onSaved(saved);
    } catch (err) {
      setSaveError(err.message);
      savingRef.current = false;
      setSaving(false);
    }
  };

  const fieldProps = (name) => ({
    id: `customer-${name}`,
    name,
    className: "customers-input",
    value: values[name],
    onChange: handleChange,
    disabled: saving,
    "aria-invalid": Boolean(errors[name]),
    "aria-describedby": errors[name] ? `customer-${name}-error` : undefined,
  });

  const errorText = (name) =>
    errors[name] && (
      <span className="customers-field-error" id={`customer-${name}-error`}>
        {errors[name]}
      </span>
    );

  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      aria-labelledby="customer-form-title"
      // A click outside must not lose what was typed
      onClose={(event, reason) => {
        if (reason !== "backdropClick" && !saving) onClose();
      }}
    >
      <form className="customers customers-form" onSubmit={handleSubmit} noValidate>
        <h2 className="customers-title" id="customer-form-title">
          {isNew ? "Add Customer" : "Edit Customer"}
        </h2>

        <div className="customers-form-grid">
          <div className="customers-field">
            <label htmlFor="customer-name">Name</label>
            <input type="text" maxLength={255} autoFocus {...fieldProps("name")} />
            {errorText("name")}
          </div>
          <div className="customers-field">
            <label htmlFor="customer-telephone">Telephone</label>
            <input
              type="text"
              maxLength={20}
              {...fieldProps("telephone")}
              readOnly={phoneLocked}
            />
            {errorText("telephone")}
          </div>
          <div className="customers-field">
            <label htmlFor="customer-type">Type</label>
            <select {...fieldProps("type")}>
              <option value="RETAIL">Retail</option>
              <option value="WHOLESALE">Wholesale</option>
            </select>
          </div>
          <div className="customers-field">
            <label htmlFor="customer-numPlate">Vehicle Number</label>
            <input type="text" maxLength={20} {...fieldProps("numPlate")} />
          </div>
          <div className="customers-field customers-field--wide">
            <label htmlFor="customer-address">Address</label>
            <input type="text" maxLength={255} {...fieldProps("address")} />
          </div>
          <div className="customers-field">
            <label htmlFor="customer-creditPeriodDays">Credit Period (days)</label>
            <input
              type="text"
              inputMode="numeric"
              {...fieldProps("creditPeriodDays")}
              disabled={saving || !admin}
            />
            {errorText("creditPeriodDays")}
            {!admin && (
              <span className="customers-hint">Only an admin can change this.</span>
            )}
          </div>
          <div className="customers-field">
            <label htmlFor="customer-creditLimit">Credit Limit (Rs.)</label>
            <input
              type="text"
              inputMode="decimal"
              placeholder="No limit"
              {...fieldProps("creditLimit")}
            />
            {errorText("creditLimit")}
            <span className="customers-hint">
              Empty means no limit. 0 means no credit.
            </span>
          </div>
          <div className="customers-field customers-field--wide">
            <label htmlFor="customer-notes">Notes</label>
            <textarea rows={2} {...fieldProps("notes")} />
          </div>
        </div>

        {saveError && (
          <p className="customers-save-error" role="alert">
            {saveError}
          </p>
        )}

        <div className="customers-form-actions">
          <button
            type="button"
            className="customers-btn customers-btn--secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="customers-btn customers-btn--primary"
            disabled={saving || (!isNew && !hasChanges)}
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default CustomerForm;
