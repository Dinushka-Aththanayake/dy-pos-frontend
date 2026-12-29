/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { useEffect, useRef, useState } from "react";
import { Autocomplete } from "@mui/material";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import "./CustomerFields.css";
import CustomerForm from "../Customers/CustomerForm/CustomerForm";
import LoadError from "../LoadError/LoadError";

// Two customers can have the same name, so the phone is shown too
const getCustomerLabel = (customer) => `${customer.name} - ${customer.telephone}`;

// Customer name, mobile number and vehicle number of an appointment, a job card
// or a bill. The phone comes from the saved customer and cannot be typed here.
// picker: the result of useCustomerPicker.
// lockedNote: why nothing can be changed here; empty when it can be changed
function CustomerFields({
  picker,
  idPrefix,
  fieldClassName,
  labelClassName,
  inputClassName = "",
  lockedNote = "",
}) {
  const { customer, name, telephone, numPlate, nameRef } = picker;
  const [listOpen, setListOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const numPlateRef = useRef(null);
  const locked = Boolean(lockedNote);
  const vehicleLocked = locked || !customer;
  // A job card from before can have a customer who still must be saved
  const canAdd = !locked || (!customer && Boolean(picker.notice));
  const focusVehicleRef = useRef(false);

  // The vehicle field can only take the focus after it is unlocked
  useEffect(() => {
    if (!customer || !focusVehicleRef.current) return;
    focusVehicleRef.current = false;
    numPlateRef.current?.focus();
  }, [customer]);

  // What is already typed or known, so it is not typed twice
  const getNewCustomerValues = () => {
    if (customer) return {};
    const typed = name.trim();
    const isPhone = !telephone && /^[+\d][\d\s-]*$/.test(typed);
    return {
      name: isPhone ? "" : typed,
      telephone: isPhone ? typed : telephone,
      numPlate,
    };
  };

  return (
    <>
      <div className={fieldClassName}>
        <label className={labelClassName} htmlFor={`${idPrefix}-customer-name`}>
          Customer Name:
        </label>
        <div className="customer-fields-search">
          <Autocomplete
            id={`${idPrefix}-customer-name`}
            className="customer-fields-name"
            disablePortal
            freeSolo
            autoHighlight
            readOnly={locked}
            disableClearable
            clearOnBlur={false}
            options={picker.matches}
            filterOptions={(options) => options}
            getOptionLabel={(option) =>
              typeof option === "string" ? option : getCustomerLabel(option)
            }
            getOptionKey={(option) => option.id}
            value={null}
            inputValue={name}
            open={listOpen && picker.matches.length > 0}
            onClose={() => setListOpen(false)}
            onInputChange={(event, value, reason) => {
              if (reason !== "input") return;
              picker.search(value);
              setListOpen(Boolean(value.trim()));
            }}
            onChange={(event, chosen) => {
              // Enter on typed text gives plain text, which is not a customer
              if (!chosen || typeof chosen === "string") return;
              focusVehicleRef.current = true;
              picker.select(chosen);
              setListOpen(false);
            }}
            renderInput={(params) => (
              <div ref={params.InputProps.ref} className="customer-fields-input">
                <input
                  {...params.inputProps}
                  ref={(node) => {
                    params.inputProps.ref.current = node;
                    nameRef.current = node;
                  }}
                  type="text"
                  className={`${inputClassName} ${locked ? "customer-fields-locked" : ""}`}
                  placeholder="Search by name or phone"
                />
              </div>
            )}
          />
          {canAdd && (
            <button
              type="button"
              className="customer-fields-add"
              aria-label="Add Customer"
              title="Add Customer"
              onClick={() => setAdding(true)}
            >
              <PersonAddIcon fontSize="small" />
            </button>
          )}
        </div>
      </div>

      <div className={fieldClassName}>
        <label className={labelClassName} htmlFor={`${idPrefix}-mobile-number`}>
          Mobile Number:
        </label>
        <input
          id={`${idPrefix}-mobile-number`}
          type="text"
          className={`${inputClassName} customer-fields-locked`}
          placeholder="Comes from the customer"
          value={telephone}
          readOnly
        />
      </div>

      <div className={fieldClassName}>
        <label className={labelClassName} htmlFor={`${idPrefix}-vehicle-number`}>
          Vehicle Number:
        </label>
        <input
          id={`${idPrefix}-vehicle-number`}
          ref={numPlateRef}
          type="text"
          className={`${inputClassName} ${vehicleLocked ? "customer-fields-locked" : ""}`}
          placeholder={customer ? "Enter Number Plate" : "Choose a customer first"}
          value={numPlate}
          onChange={(e) => picker.setNumPlate(e.target.value.toUpperCase())}
          readOnly={vehicleLocked}
        />
      </div>

      {(picker.loadError || picker.notice) && (
        <p className="customer-fields-notice">
          {picker.loadError ? (
            <LoadError message={picker.loadError} onRetry={picker.load} />
          ) : (
            <span role="status">{picker.notice}</span>
          )}
        </p>
      )}

      {locked && <p className="customer-fields-note">{lockedNote}</p>}

      {adding && (
        <CustomerForm
          customer={null}
          newValues={getNewCustomerValues()}
          phoneLocked={locked}
          onClose={() => {
            setAdding(false);
            // "Already exists" means another computer added this customer
            picker.load();
          }}
          onSaved={(created) => {
            focusVehicleRef.current = !locked;
            picker.addCreated(created);
            if (locked) picker.setNumPlate(numPlate);
            setAdding(false);
          }}
        />
      )}
    </>
  );
}

export default CustomerFields;
