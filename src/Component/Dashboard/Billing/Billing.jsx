import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import "./Billing.css";
import { Autocomplete, TextField } from "@mui/material";
import BillCustomer from "./BillCustomer/BillCustomer";
import Checkout from "./Checkout/Checkout";
import CustomerFields from "../CustomerFields/CustomerFields";
import LoadError from "../LoadError/LoadError";
import { showConfirm, showDialog } from "../../../dialogs";
import { formatMoney, getJson, postJson } from "../../../posApi";
import { useCustomerPicker } from "../../../useCustomerPicker";
import {
  checkFinalized,
  finalizeBill,
  fromCents,
  getBillCents,
  getRowCents,
  getStockPrice,
  loadBill,
  toCents,
  toDueDateIso,
  toSriLankaDay,
} from "../../../billHelpers";

// Visual only: the item table shows at least this many lines
const MIN_ITEM_ROWS = 5;
// Fewer lines when the services of a job card are shown below the items
const MIN_ITEM_ROWS_WITH_SERVICES = 2;

const SAVE_TIMEOUT_MS = 30000;

const saveJson = (path, body) =>
  postJson(path, body, { timeoutMs: SAVE_TIMEOUT_MS });

const formatCents = (cents) => formatMoney(fromCents(cents));

function Billing() {
  const navigate = useNavigate();
  const location = useLocation();
  const { jobCard, holdbill } = location.state || {};
  const [bill, setBill] = useState(holdbill);
  const [jobcard, setJobcard] = useState(jobCard);
  const [inventory, setInventory] = useState([]);
  const [inventoryError, setInventoryError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [discount, setDiscount] = useState(bill?.discount || 0);
  // Read from state, not from the page link, so the next bill on this screen
  // never belongs to the job card of the bill before it
  const jobCardId = jobcard?.id || bill?.jobCard?.id || null;
  const [saleType, setSaleType] = useState(holdbill?.saleType || "RETAIL");
  // Only set when staff chose a due date; "" means the customer's credit period
  const [dueDay, setDueDay] = useState(
    holdbill?.dueDate ? toSriLankaDay(holdbill.dueDate) : ""
  );
  // The checkout window: null or { print }
  const [checkout, setCheckout] = useState(null);
  // A held bill knows its customer; a job card only has the phone number
  const customerPicker = useCustomerPicker(
    {
      customer: holdbill?.customer,
      name: jobcard?.customerName || bill?.customerName,
      telephone: jobcard?.customerTelephone || bill?.customerTelephone,
      numPlate: jobcard?.numPlate || bill?.customerNumPlate,
    },
    // The due date came from the customer before
    () => setDueDay("")
  );
  const linkedCustomer = customerPicker.customer;
  const [saving, setSaving] = useState(false);
  // Locks at once; the disabled buttons only appear after the next redraw
  const savingRef = useRef(false);
  // Set when the connection failed during finalize and the result is not known
  const uncertainBillRef = useRef(null);

  const [products, setProducts] = useState(
    bill?.items?.map((item) => ({
      itemId: item.id,
      inventoryId: item.inventory.id,
      barcode: item.inventory.product.barCode,
      name: item.inventory.product.name,
      price: Number(item.unitPrice),
      discount: 0,
      quantity: item.quantity,
    })) || [
      {
        barcode: "",
        name: "",
        price: 0,
        discount: 0,
        quantity: 0,
      },
    ]
  );

  const [services, setServices] = useState(
    jobCard?.jobs?.map((job) => ({
      id: job.id,
      serviceCode: job.id,
      name: job.title || "",
      employee: job?.employee?.firstName || "",
      price: Number(job.charge || 0),
    })) ||
      bill?.jobCard?.jobs.map((service) => ({
        id: service.id,
        serviceCode: service.id || "",
        name: service.title || "",
        employee: service.employee.firstName || "",
        price: Number(service.charge || 0),
      })) ||
      []
  );

  const loadInventory = useCallback(() => {
    setInventoryError("");
    getJson("/inventories/search?available=true")
      .then((data) => setInventory(Array.isArray(data) ? data : []))
      .catch((err) => setInventoryError(`Items not loaded: ${err.message}`));
  }, []);

  useEffect(() => {
    loadInventory();
  }, [loadInventory]);

  const resetForm = () => {
    customerPicker.reset();
    setProducts([
      {
        barcode: "",
        name: "",
        price: 0,
        discount: 0,
        quantity: 0,
      },
    ]);
    setServices([]);
    setSearchTerm("");
    setSelectedProduct(null);
    setJobcard(null);
    setBill(null);
    setDiscount(0);
    setSaleType("RETAIL");
    setDueDay("");
    uncertainBillRef.current = null;
    // Forget the held bill or job card this screen was opened with
    navigate("/billing", { replace: true, state: null });
  };

  const options = useMemo(
    () => (Array.isArray(inventory) ? inventory : []),
    [inventory]
  );

  const normalizeSearchText = useCallback((value) => {
    return String(value ?? "")
      .trim()
      .toLocaleLowerCase()
      .replace(/["']/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }, []);

  const filter = useCallback((availableOptions, { inputValue }) => {
    const normalizedInput = normalizeSearchText(inputValue);
    const searchWords = normalizedInput.split(" ").filter(Boolean);

    if (searchWords.length === 0) return [];

    return availableOptions
      .filter((item) => {
        if (!item?.product) return false;

        const searchableFields = [
          item.product.barCode,
          item.product.name,
          item.product.brand,
        ].map(normalizeSearchText);

        // Every search word must match within the same field. Joining the
        // fields into one string would let a multi-word query match fragments
        // from different fields. (Stale rows in the list were a rendering
        // issue, fixed with getOptionKey below, not a filter issue.)
        return searchableFields.some((field) =>
          searchWords.every((word) => field.includes(word))
        );
      })
      .reverse();
  }, [normalizeSearchText]);

  const trimmedSearchTerm = searchTerm.trim();

  // Keep Autocomplete's option list empty while the input is empty so stale
  // matches from a previous search cannot remain visible.
  const filteredOptions = useMemo(() => {
    if (!trimmedSearchTerm) return [];
    return filter(options, { inputValue: trimmedSearchTerm });
  }, [filter, options, trimmedSearchTerm]);

  // Every bill belongs to a saved customer
  const checkCustomer = async () => {
    if (!linkedCustomer) {
      await showDialog({
        type: "error",
        title: "Customer Missing",
        message: customerPicker.problem,
      });
      return false;
    }
    // The server fills an empty vehicle with the one saved for the customer
    if (customerPicker.numPlate.trim() || !linkedCustomer.numPlate) return true;
    return showConfirm({
      type: "warning",
      title: "No Vehicle Number",
      message:
        "The Vehicle Number is empty. This bill will show the customer's saved " +
        `vehicle, ${linkedCustomer.numPlate}. Continue?`,
      buttons: ["Yes", "No"],
    });
  };

  // Runs one save at a time, so a double click cannot make two bills
  const runOnce = async (action) => {
    if (savingRef.current) return undefined;
    savingRef.current = true;
    setSaving(true);
    try {
      return await action();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleAddProduct = (product) => {
    if (!product && !selectedProduct) return;
    const productToAdd = product || selectedProduct;

    const newProduct = {
      inventoryId: productToAdd.id,
      barcode: productToAdd.product.barCode,
      name: productToAdd.product.name,
      price: getStockPrice(productToAdd, saleType),
      discount: 0,
      quantity: 1,
    };

    setProducts((currentProducts) => {
      const existingIndex = currentProducts.findIndex(
        (item) => item.inventoryId === productToAdd.id
      );
      const updatedProducts = currentProducts.map((item) => ({ ...item }));

      if (existingIndex !== -1) {
        updatedProducts[existingIndex].quantity += 1;
        return updatedProducts;
      }

      const emptyIndex = currentProducts.findIndex(
        (item) => item.barcode === ""
      );
      if (emptyIndex !== -1) {
        updatedProducts[emptyIndex] = newProduct;
      } else {
        updatedProducts.push(newProduct);
      }

      return updatedProducts;
    });
    setSelectedProduct(null);
    setSearchTerm("");
  };

  const handleUpdateProduct = (index, field, value) => {
    const updated = products.map((item) => ({ ...item }));
    updated[index][field] = Number(value) || 0;
    updated[index].error = undefined;
    setProducts(updated);
  };

  // Puts the retail or wholesale price on every item. The new prices are sent
  // when the bill is saved, after the sale type itself.
  const changeSaleType = async (newType) => {
    if (newType === saleType) return;
    try {
      const updated = [];
      for (const row of products) {
        if (!row.inventoryId) {
          updated.push(row);
          continue;
        }
        const isSameStock = (stock) => stock.id === row.inventoryId;
        let stock = inventory.find(isSameStock);
        if (!stock) {
          // A held bill can hold the last piece, which is not in the list
          const found = await getJson(
            `/inventories/search?barCode=${encodeURIComponent(row.barcode)}`
          );
          stock = Array.isArray(found) ? found.find(isSameStock) : null;
        }
        if (!stock) throw new Error(`No price was found for ${row.name}.`);
        updated.push({
          ...row,
          price: getStockPrice(stock, newType),
          error: undefined,
        });
      }
      setProducts(updated);
      setSaleType(newType);
    } catch (error) {
      await showDialog({
        type: "error",
        title: "Bill Type Not Changed",
        message: error.message,
      });
    }
  };

  const handleSaleTypeChange = (newType) =>
    runOnce(() => changeSaleType(newType));

  const deleteItem = async (index) => {
    const item = products[index];

    // If item has an ID, it exists in DB and should be deleted
    if (item.itemId) {
      try {
        await saveJson("/items/delete", { id: item.itemId });
      } catch (error) {
        // Already deleted when an earlier reply was lost
        if (error.message !== "Item not found") {
          await showDialog({
            type: "error",
            title: "Delete Failed",
            message: `Failed to delete item from bill.\n${error.message}`,
          });
          return; // exit early if delete fails
        }
      }
    }

    // Remove from UI list
    const updated = [...products];
    updated.splice(index, 1);
    setProducts(updated);
  };

  const handleDelete = (index) => runOnce(() => deleteItem(index));

  const handleServiceChange = (index, field, value) => {
    const updated = [...services];
    updated[index][field] =
      field === "price" || field === "discount" ? Number(value) || 0 : value;
    setServices(updated);
  };

  // Added up in cents, the same way the server does it
  const totalItemCents = products.reduce(
    (sum, i) => sum + getRowCents({ ...i, discount: 0 }),
    0
  );
  const finalItemCents = products.reduce((sum, i) => sum + getRowCents(i), 0);
  const itemDiscountCents = totalItemCents - finalItemCents;
  const minItemRows =
    services.length > 0 ? MIN_ITEM_ROWS_WITH_SERVICES : MIN_ITEM_ROWS;
  const totalServiceCents = services.reduce((sum, s) => sum + toCents(s.price), 0);
  const totalBillCents = finalItemCents + totalServiceCents;
  const finalBillCents = totalBillCents - toCents(discount);

  // Saves the bill, its items and its services, then reads the bill back.
  // Throws when anything was not saved, so an incomplete bill is never paid.
  const saveDraft = async () => {
    // 1. The bill first, so the server knows the sale type before the items
    const savedBill = await saveJson("/bills/upsert", {
      id: bill?.id || undefined,
      customerName: customerPicker.name,
      customerTelephone: customerPicker.telephone,
      customerNumPlate: customerPicker.numPlate.trim(),
      customerId: linkedCustomer.id,
      saleType,
      dueDate: dueDay ? toDueDateIso(dueDay) : null,
      jobCardId,
      branchId: 1,
      discount: fromCents(toCents(discount)),
    });
    const billId = Number(savedBill.id);
    // Remembered at once, so another try updates this bill
    setBill((current) => ({ ...current, id: billId }));

    // 2. Items. The price on screen is always sent.
    const rows = products.map((row) => ({ ...row, error: undefined }));
    if (bill?.id && rows.some((row) => row.inventoryId && !row.itemId)) {
      // An earlier try may have saved an item without us getting the reply
      const known = new Set(rows.map((row) => row.itemId));
      const { items } = await loadBill(billId);
      rows.forEach((row) => {
        if (!row.inventoryId || row.itemId) return;
        const match = items.find(
          (item) => !known.has(item.id) && item.inventory.id === row.inventoryId
        );
        if (match) {
          row.itemId = match.id;
          known.add(match.id);
        }
      });
    }

    const failures = [];
    for (const row of rows) {
      if (!row.inventoryId) continue; // the empty first line
      try {
        const item = await saveJson("/items/upsert", {
          id: row.itemId || undefined,
          billId,
          inventoryId: row.inventoryId,
          quantity: row.quantity,
          unitPrice: fromCents(toCents(row.price) - toCents(row.discount)),
        });
        row.itemId = item.id;
      } catch (error) {
        row.error = error.message;
        failures.push(`${row.name}: ${error.message}`);
        if (error.status === 0) break; // no connection, the rest fails too
      }
    }
    setProducts(rows);

    // 3. Services of the job card
    const jobs = jobcard?.jobs || bill?.jobCard?.jobs || [];
    if (failures.length === 0) {
      for (const service of services) {
        const job = jobs.find((j) => j.id === service.id);
        if (!job) continue;
        try {
          await saveJson("/jobs/upsert", {
            jobCardId,
            id: job.id,
            title: job.title,
            employeeId: job.employee.id,
            startTime: job.startTime,
            expectedEndTime: job.expectedEndTime,
            endTime: job.endTime,
            charge: service.price, // updated price
          });
        } catch (error) {
          failures.push(`${service.name}: ${error.message}`);
        }
      }
    }
    if (failures.length > 0) {
      throw new Error(
        `The bill is not complete. These could not be saved:\n${failures.join("\n")}`
      );
    }

    // 4. The saved bill must be the bill on the screen
    const saved = await loadBill(billId);
    const savedCents = getBillCents(saved);
    if (savedCents !== finalBillCents) {
      throw new Error(
        `The saved bill is ${formatCents(savedCents)}, but the screen shows ` +
          `${formatCents(finalBillCents)}. Hold the bill, open it again from ` +
          "Hold Bills and check the items."
      );
    }
    return saved;
  };

  // The sale is complete from here on; nothing below may ask to finalize again
  const finishSale = async (finalBill, { print, change = 0 }) => {
    const lines = ["Bill saved successfully!"];
    if (finalBill.customer) {
      lines.push(`Total: ${formatMoney(finalBill.totalAmount)}`);
      if (finalBill.creditAppliedAmount > 0) {
        lines.push(`Savings used: ${formatMoney(finalBill.creditAppliedAmount)}`);
      }
      if (finalBill.overpaymentCreditAdded > 0) {
        lines.push(
          `Added to savings: ${formatMoney(finalBill.overpaymentCreditAdded)}`
        );
      }
      lines.push(
        `Paid${finalBill.creditAppliedAmount > 0 ? " (with savings)" : ""}: ` +
          formatMoney(finalBill.paidAmount)
      );
      if (finalBill.remainingAmount > 0) {
        lines.push(`Remaining: ${formatMoney(finalBill.remainingAmount)}`);
        if (finalBill.dueDate) {
          lines.push(`Due date: ${toSriLankaDay(finalBill.dueDate)}`);
        }
      }
    }
    if (change > 0) lines.push(`Change to give: ${formatMoney(change)}`);

    let type = "info";
    if (jobCardId) {
      try {
        await saveJson("/jobcards/complete", { id: jobCardId });
      } catch (error) {
        type = "warning";
        lines.push(
          "",
          `The sale is complete, but job card ${jobCardId} could not be marked ` +
            `as completed: ${error.message}`
        );
      }
    }

    setCheckout(null);
    await showDialog({ type, message: lines.join("\n") });
    resetForm();
    if (print) {
      navigate("/history/show", {
        state: {
          billid: finalBill.id,
          autoprint: true, // Set to true to trigger auto-print
          savingsUsed: finalBill.creditAppliedAmount || 0,
          savingsAdded: finalBill.overpaymentCreditAdded || 0,
        },
      });
    } else {
      loadInventory();
    }
  };

  // Looks up the result of a finalize that lost its connection.
  // Returns true when the bill turned out to be completed.
  const settleUncertainBill = async ({ print, change }) => {
    const completed = await checkFinalized(uncertainBillRef.current);
    uncertainBillRef.current = null;
    if (!completed) return false;
    await finishSale(completed, { print, change });
    return true;
  };

  // Sends finalize and remembers the bill when the result is not known
  const sendFinalize = async (body) => {
    try {
      return await finalizeBill(body);
    } catch (error) {
      if (error.unknown) uncertainBillRef.current = body.id;
      throw error;
    }
  };

  const showSaveError = (error) =>
    showDialog({
      type: "error",
      title: "Error",
      message: error.message || "Error saving bill. Please try again.",
    });

  const saveBill = async (print) => {
    try {
      if (uncertainBillRef.current && (await settleUncertainBill({ print }))) return;
      if (!(await checkCustomer())) return;
      if (finalBillCents < 0) {
        throw new Error("The discount is more than the bill total.");
      }
      setCheckout({ print });
    } catch (error) {
      console.error("Save error:", error);
      await showSaveError(error);
    }
  };

  const holdBill = async () => {
    try {
      if (uncertainBillRef.current && (await settleUncertainBill({}))) return;
      if (!(await checkCustomer())) return;
      await saveDraft();
      await showDialog({
        type: "info",
        message: "Bill held successfully!",
      });
      resetForm();
      loadInventory();
    } catch (error) {
      console.error("Hold error:", error);
      await showSaveError(error);
    }
  };

  const handleSave = () => runOnce(() => saveBill(false));
  const handlePrintAndSave = () => runOnce(() => saveBill(true));
  const handleHold = () => runOnce(holdBill);

  const handleCancel = async () => {
    const confirm = await showConfirm({
      type: "warning",
      title: "Cancel Bill",
      message: "Are you sure you want to cancel this bill?",
      buttons: ["Yes", "No"],
    });
    if (confirm) {
      resetForm();
    }
  };

  return (
    <div className="billing">
      {/* Nothing on the bill can change while it is being saved */}
      <div className="billing-layout" {...(saving && { inert: "" })}>
      <div className="billing-main">
        {/* Customer Info */}
        <section className="billing-panel billing-customer" aria-label="Customer details">
          <CustomerFields
            picker={customerPicker}
            idPrefix="billing"
            fieldClassName="billing-field"
            labelClassName="billing-label"
            inputClassName="billing-input"
            lockedNote={
              jobCardId
                ? `These details come from job card ${jobCardId}. ` +
                  "To change them, edit the job card."
                : ""
            }
          />
          {linkedCustomer && (
            <BillCustomer
              customer={linkedCustomer}
              onChange={jobCardId ? undefined : customerPicker.clear}
            />
          )}
        </section>

        {/* Product Section */}
        <section className="billing-panel" aria-label="Items">
          <fieldset className="billing-type">
            <legend className="billing-label">Bill Type:</legend>
            {[
              ["RETAIL", "Retail"],
              ["WHOLESALE", "Wholesale"],
            ].map(([value, label]) => (
              <label key={value} className="billing-type-option">
                <input
                  type="radio"
                  name="billing-sale-type"
                  value={value}
                  checked={saleType === value}
                  onChange={() => handleSaleTypeChange(value)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          {inventoryError && (
            <p style={{ marginBottom: "10px" }}>
              <LoadError message={inventoryError} onRetry={loadInventory} />
            </p>
          )}
          <div className="billing-search">
            <Autocomplete
              disablePortal
              freeSolo={false}
              options={filteredOptions}
              filterOptions={(matchingOptions) => matchingOptions}
              getOptionLabel={(item) => {
                if (!item?.product) return "";
                const { product } = item;
                const price = getStockPrice(item, saleType).toFixed(2);
                return `${product.barCode} - ${product.name} - Rs.${price} - ${product.brand}`;
              }}
              // MUI keys rows by label by default. Stock records of one product
              // at one price share a label, and duplicate keys left stale rows.
              getOptionKey={(option) => option.id}
              isOptionEqualToValue={(option, value) =>
                Boolean(option && value && option.id === value.id)
              }
              value={selectedProduct}
              inputValue={searchTerm}
              open={trimmedSearchTerm.length > 0}
              openOnFocus={false}
              onInputChange={(event, value, reason) => {
                if (reason === "input" || reason === "clear") {
                  setSearchTerm(value ?? "");
                  if (!(value ?? "").trim()) setSelectedProduct(null);
                }
              }}
              onChange={(event, newValue) => {
                if (newValue) handleAddProduct(newValue);
              }}
              autoHighlight
              clearOnBlur={false}
              sx={{ flex: 1 }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Search (Barcode / Name / Brand)…"
                  variant="outlined"
                  fullWidth
                  size="small"
                />
              )}
            />

            <button
              type="button"
              className="billing-btn billing-btn--primary billing-btn--add"
              onClick={() => {
                const [firstMatch] = filteredOptions;
                if (firstMatch) handleAddProduct(firstMatch);
              }}
            >
              Add Item
            </button>
          </div>

          <div className="billing-table-scroll">
          <table className="billing-table">
            <thead>
              <tr>
                <th scope="col">Barcode</th>
                <th scope="col">Name</th>
                <th scope="col" className="is-num">
                  {saleType === "WHOLESALE" ? "Wholesale Price" : "Unit Price"}
                </th>
                <th scope="col" className="is-num">Discount</th>
                <th scope="col" className="is-num">Quantity</th>
                <th scope="col" className="is-num">Total</th>
                <th scope="col" className="is-action">Action</th>
              </tr>
            </thead>
            <tbody>
              {products.map((item, i) => (
                <tr
                  key={i}
                  className={item.barcode === "" ? "is-placeholder" : undefined}
                >
                  <td className="is-code">{item.barcode}</td>
                  <td className="is-name">
                    {item.name}
                    {item.error && (
                      <span className="billing-row-error">{item.error}</span>
                    )}
                  </td>
                  <td className="is-num">
                    <span className="billing-money">
                    <span className="billing-money-prefix">Rs.</span>
                    <input
                      type="number"
                      aria-label={`Unit Price ${item.name}`.trim()}
                      value={item.price}
                      onChange={(e) =>
                        handleUpdateProduct(i, "price", e.target.value)
                      }
                      min="0"
                    />
                    </span>
                  </td>
                  <td className="is-num">
                    <span className="billing-money">
                    <span className="billing-money-prefix">Rs.</span>
                    <input
                      type="number"
                      aria-label={`Discount ${item.name}`.trim()}
                      value={item.discount}
                      onChange={(e) =>
                        handleUpdateProduct(i, "discount", e.target.value)
                      }
                      min="0"
                    />
                    </span>
                  </td>
                  <td className="is-num">
                    <input
                      type="number"
                      className="billing-qty"
                      aria-label={`Quantity ${item.name}`.trim()}
                      value={item.quantity}
                      onChange={(e) =>
                        handleUpdateProduct(i, "quantity", e.target.value)
                      }
                    />
                  </td>
                  <td className="is-num is-total">
                    Rs.
                    {fromCents(getRowCents(item)).toFixed(2)}
                  </td>
                  <td className="is-action">
                    <button
                      type="button"
                      className="billing-btn billing-btn--danger billing-btn--sm"
                      aria-label={`Delete ${item.name}`.trim()}
                      onClick={() => handleDelete(i)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {/* Faint ruled lines so the table keeps a steady height */}
              {Array.from(
                { length: Math.max(0, minItemRows - products.length) },
                (_, i) => (
                  <tr key={`filler-${i}`} className="is-filler" aria-hidden="true">
                    <td colSpan={7} />
                  </tr>
                )
              )}
            </tbody>
          </table>
          </div>

          <div className="billing-subtotals">
            <div>Total Item Price: <span className="num">Rs.{fromCents(totalItemCents).toFixed(2)}</span></div>
            <div>Discount: <span className="num">Rs.{fromCents(itemDiscountCents).toFixed(2)}</span></div>
            <div>
              <strong>Final Item Price: <span className="num">Rs.{fromCents(finalItemCents).toFixed(2)}</span></strong>
            </div>
          </div>
        </section>

        {/* Service Section */}
        {services.length > 0 && (
          <section className="billing-panel" aria-label="Services">
            <div className="billing-table-scroll">
            <table className="billing-table">
              <thead>
                <tr>
                  <th scope="col">Service Code</th>
                  <th scope="col">Name</th>
                  <th scope="col">Employee</th>
                  <th scope="col" className="is-num">Price</th>
                </tr>
              </thead>
              <tbody>
                {services.map((service, i) => (
                  <tr key={i}>
                    <td className="is-code">{service.serviceCode}</td>
                    <td className="is-name">{service.name}</td>
                    <td>{service.employee}</td>
                    <td className="is-num">
                      <span className="billing-money">
                      <span className="billing-money-prefix">Rs.</span>
                      <input
                        type="number"
                        aria-label={`Price ${service.name}`.trim()}
                        value={service.price}
                        onChange={(e) =>
                          handleServiceChange(i, "price", e.target.value)
                        }
                      />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>

            <div className="billing-subtotals">
              <div>Total Service Price: <span className="num">Rs.{fromCents(totalServiceCents).toFixed(2)}</span></div>
              <div>Discount: <span className="num">Rs.0.00</span></div>
              <div>
                <strong>
                  Final Service Price: <span className="num">Rs.{fromCents(totalServiceCents).toFixed(2)}</span>
                </strong>
              </div>
            </div>
          </section>
        )}
      </div>

      <aside className="billing-summary" aria-label="Bill summary">
        {/* Final Total */}
        <div className="billing-panel billing-totals">
          <div className="billing-totals-row">
            <span>Total Bill:</span>
            <span className="num">Rs.{fromCents(totalBillCents).toFixed(2)}</span>
          </div>
          <div className="billing-totals-row">
            <label htmlFor="billing-bill-discount">Discount:</label>
            <span className="billing-money">
            <span className="billing-money-prefix">Rs.</span>
            <input
              id="billing-bill-discount"
              type="number"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              min="0"
            />
            </span>
          </div>
          <div className="billing-final">
            <span className="billing-final-label">Final Bill:</span>
            <strong className="billing-final-value">Rs.{fromCents(finalBillCents).toFixed(2)}</strong>
          </div>
        </div>

        {/* Footer */}
        <div className="billing-panel billing-actions">
          <button
            type="button"
            className="billing-btn billing-btn--success billing-btn--lg"
            onClick={handlePrintAndSave}
            disabled={saving}
          >
            Print & Save
          </button>
          <button
            type="button"
            className="billing-btn billing-btn--primary"
            onClick={handleSave}
            disabled={saving}
          >
            Save
          </button>
          <button
            type="button"
            className="billing-btn billing-btn--secondary"
            onClick={handleHold}
            disabled={saving}
          >
            Hold
          </button>
          <button
            type="button"
            className="billing-btn billing-btn--secondary"
            onClick={() => navigate("hold")}
          >
            Hold Bills
          </button>
          <div className="billing-actions-cancel">
            <button
              type="button"
              className="billing-btn billing-btn--danger"
              onClick={handleCancel}
            >
              Cancel
            </button>
          </div>
        </div>
      </aside>
      </div>

      {checkout && (
        <Checkout
          customerId={linkedCustomer.id}
          customerName={linkedCustomer.name}
          billCents={finalBillCents}
          dueDay={dueDay}
          onDueDayChange={setDueDay}
          onSaveBill={saveDraft}
          onFinalize={sendFinalize}
          onCheckAgain={(change) =>
            settleUncertainBill({ print: checkout.print, change })
          }
          onDone={(result, change) =>
            finishSale(result, { print: checkout.print, change })
          }
          print={checkout.print}
          onClose={() => setCheckout(null)}
        />
      )}
    </div>
  );
}

export default Billing;
