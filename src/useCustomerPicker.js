// useCustomerPicker.js - The saved customer of an appointment, a job card or a bill
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getJson } from "./posApi";

// Customer matches shown under the name field
const MAX_MATCHES = 50;

// Keeps letters of every language, so Sinhala and Tamil names can be found
const normalizeText = (value) =>
  String(value ?? "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

// +94771234567 and 077 123 4567 are the same phone
const getDigits = (value) =>
  String(value ?? "")
    .replace(/\D/g, "")
    .replace(/^94(?=\d{9}$)/, "0");

// Appointments and job cards keep no customer id, so the phone number tells
// which saved customer they belong to
const findByPhone = (list, telephone) => {
  const digits = getDigits(telephone);
  if (digits.length < 7) return undefined;
  return list.find((customer) => getDigits(customer.telephone) === digits);
};

// record: the appointment, job card or bill the screen was opened with.
// onCustomerReplaced: the chosen customer was taken off or changed.
export const useCustomerPicker = (record = {}, onCustomerReplaced) => {
  // Inactive customers are loaded too, to explain why they cannot be used
  const [allCustomers, setAllCustomers] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [customer, setCustomer] = useState(
    record.customer?.isActive === false ? null : record.customer || null
  );
  const [name, setName] = useState(record.name || "");
  const [telephone, setTelephone] = useState(record.telephone || "");
  // The vehicle belongs to this record, because a customer can have several
  const [numPlate, setNumPlate] = useState(record.numPlate || "");
  const nameRef = useRef(null);

  const load = useCallback(() => {
    setLoadError("");
    getJson("/customers/search")
      .then((data) => {
        setAllCustomers(Array.isArray(data) ? data : []);
        setLoaded(true);
      })
      .catch((error) =>
        setLoadError(`Customer list not loaded: ${error.message}`)
      );
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const known = customer ? undefined : findByPhone(allCustomers, telephone);

  // Links the customer of the appointment, job card or bill by phone number
  useEffect(() => {
    if (!known?.isActive) return;
    setCustomer(known);
    setName(known.name);
    setTelephone(known.telephone);
  }, [known]);

  // Every word must match within the name or within the phone number
  const matches = useMemo(() => {
    const words = normalizeText(name).split(" ").filter(Boolean);
    if (words.length === 0) return [];
    return allCustomers
      .filter(
        (item) =>
          item.isActive &&
          [item.name, item.telephone]
            .map(normalizeText)
            .some((field) => words.every((word) => field.includes(word)))
      )
      .slice(0, MAX_MATCHES);
  }, [allCustomers, name]);

  // Typing a name starts a new search, so the old customer's phone and vehicle
  // must not stay
  const search = (text) => {
    setName(text);
    setTelephone("");
    if (customer) {
      setCustomer(null);
      setNumPlate("");
      onCustomerReplaced?.();
    }
  };

  const select = (chosen) => {
    if (customer && customer.id !== chosen.id) {
      setNumPlate("");
      onCustomerReplaced?.();
    }
    setCustomer(chosen);
    setName(chosen.name);
    setTelephone(chosen.telephone);
  };

  // A customer that was just created, with the vehicle typed in that window
  const addCreated = (created) => {
    setAllCustomers((current) => [...current, created]);
    select(created);
    if (created.numPlate) setNumPlate(created.numPlate);
  };

  const clear = () => {
    search("");
    nameRef.current?.focus();
  };

  const reset = () => {
    setCustomer(null);
    setName("");
    setTelephone("");
    setNumPlate("");
  };

  let notice = "";
  if (loaded && !customer && name.trim()) {
    if (known) {
      notice =
        "This customer is not active. Ask an admin to activate them on the " +
        "Customers page, or choose another customer.";
    } else if (telephone) {
      notice = "This customer is not saved yet. Press Add Customer to save them.";
    } else if (matches.length === 0) {
      notice = "No saved customer found. Press Add Customer.";
    }
  }

  // Why this cannot be saved yet; empty when a customer is chosen
  let problem = "";
  if (!customer) {
    problem =
      !loaded && !loadError && name.trim()
        ? "The customer list is still loading. Please try again in a moment."
        : loadError ||
          notice ||
          "Choose a customer from the list, or press Add Customer.";
  }

  return {
    customer,
    problem,
    name,
    telephone,
    numPlate,
    setNumPlate,
    nameRef,
    matches,
    notice,
    loadError,
    load,
    search,
    select,
    addCreated,
    clear,
    reset,
  };
};
