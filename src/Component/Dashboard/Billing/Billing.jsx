import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import "./Billing.css";
import { Autocomplete, TextField } from "@mui/material";
import { getJson, postJson } from "../../../posApi";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

// Visual only: the item table shows at least this many lines
const MIN_ITEM_ROWS = 5;

// Customer matches shown under the name field
const MAX_CUSTOMER_MATCHES = 50;

// Keeps letters of every language, so Sinhala and Tamil names can be found
const normalizeCustomerText = (value) =>
  String(value ?? "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

const getCustomerLabel = (customer) =>
  [customer.name, customer.numPlate, customer.telephone]
    .filter(Boolean)
    .join(" - ");

const getDigits = (value) => String(value ?? "").replace(/\D/g, "");

// Utility for showing dialogs
const showDialog = async (options) => {
  if (window.electronAPI && window.electronAPI.showMessageBox) {
    await window.electronAPI.showMessageBox(options);
  } else {
    window.alert(options.message || options.title || "");
  }
};

// Utility for showing confirmation dialogs
const showConfirm = async (options) => {
  if (window.electronAPI && window.electronAPI.showMessageBox) {
    const result = await window.electronAPI.showMessageBox({
      type: options.type || "question",
      buttons: options.buttons || ["Yes", "No"],
      title: options.title || "Confirm",
      message: options.message || "",
      defaultId: 0,
      cancelId: 1,
    });
    return result.response === 0;
  } else {
    return window.confirm(options.message || options.title || "Are you sure?");
  }
};

function Billing() {
  const navigate = useNavigate();
  const location = useLocation();
  const { jobCard, holdbill } = location.state || {};
  // console.log("Job Card:", jobCard);
  // console.log("Hold Bill:", holdbill);
  const [bill, setBill] = useState(holdbill);
  const [jobcard, setJobcard] = useState(jobCard);
  const token = localStorage.getItem("access_token");
  const [inventory, setInventory] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [discount, setDiscount] = useState(bill?.discount || 0);
  const jobCardId = jobcard?.id || holdbill?.jobCard?.id;
  const [billId, setBillId] = useState(bill?.id || null);
  // console.log("Job Card ID:", jobCardId);

  const [customerTelephone, setCustomerTelephone] = useState(
    jobcard?.customerTelephone || bill?.customerTelephone || ""
  );
  const [customerNumPlate, setNumberPlate] = useState(
    jobcard?.numPlate || bill?.customerNumPlate || ""
  );
  const [customerName, setCustomerName] = useState(
    jobcard?.customerName || bill?.customerName || ""
  );

  // Saved customers for the name search, and the one this bill belongs to
  const [customers, setCustomers] = useState([]);
  const [linkedCustomer, setLinkedCustomer] = useState(holdbill?.customer || null);
  const [customerListOpen, setCustomerListOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // Locks at once; the disabled buttons only appear after the next redraw
  const savingRef = useRef(false);

  const [products, setProducts] = useState(
    bill?.items?.map((item) => ({
      itemId: item.id,
      inventoryId: item.inventory.id,
      barcode: item.inventory.product.barCode,
      name: item.inventory.product.name,
      price: Number(item.unitPrice),
      inventorySellPrice: Number(item.inventory.sellPrice),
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
  console.log("Services:", services);

  useEffect(() => {
    fetch(`${API_BASE_URL}/inventories/search?available=true`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
    })
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) setInventory(data);
        else setInventory([]);
      })
      .catch((err) => console.error("Inventory fetch error:", err));

    // Billing must keep working without this list, so errors are only logged
    getJson("/customers/search?isActive=true")
      .then((data) => setCustomers(Array.isArray(data) ? data : []))
      .catch((err) => console.error("Customer fetch error:", err));
  }, []);

  const resetForm = () => {
    setCustomerName("");
    setCustomerTelephone("");
    setNumberPlate("");
    setLinkedCustomer(null);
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

  // Same rule as the item search: every word must match within one field
  const customerMatches = useMemo(() => {
    const words = normalizeCustomerText(customerName).split(" ").filter(Boolean);
    if (words.length === 0) return [];
    return customers
      .filter((customer) =>
        [customer.name, customer.numPlate, customer.telephone]
          .map(normalizeCustomerText)
          .some((field) => words.every((word) => field.includes(word)))
      )
      .slice(0, MAX_CUSTOMER_MATCHES);
  }, [customers, customerName]);

  const handleSelectCustomer = (customer) => {
    setLinkedCustomer(customer);
    setCustomerName(customer.name);
    setCustomerTelephone(customer.telephone);
    setNumberPlate(customer.numPlate || "");
    setCustomerListOpen(false);
  };

  const handleCustomerNameInput = (value) => {
    setCustomerName(value);
    setCustomerListOpen(Boolean(value.trim()));
    if (linkedCustomer) {
      // A different name means a different customer, so do not keep the old
      // customer's phone and vehicle on this bill
      if (customerTelephone === linkedCustomer.telephone) setCustomerTelephone("");
      if (customerNumPlate === (linkedCustomer.numPlate || "")) setNumberPlate("");
      setLinkedCustomer(null);
    }
  };

  // Finds the customer for this bill by phone number, or creates a new one.
  // Returns null for a walk-in bill. A problem here must never stop a sale.
  const resolveCustomerId = async () => {
    if (linkedCustomer) return linkedCustomer.id;

    const telephone = customerTelephone.replace(/[\s-]/g, "");
    const name = customerName.trim();
    if (!name || telephone.length < 7 || telephone.length > 20) return null;

    try {
      const hasSameNumber = (customer) =>
        getDigits(customer.telephone) === getDigits(telephone);
      let found = customers.find(hasSameNumber);
      if (!found) {
        const matches = await getJson(
          `/customers/search?search=${encodeURIComponent(telephone)}`
        );
        found = Array.isArray(matches) ? matches.find(hasSameNumber) : null;
      }
      // The server does not accept bills for inactive customers
      if (found) return found.isActive ? found.id : null;

      const numPlate = customerNumPlate.trim();
      const created = await postJson("/customers/create", {
        name,
        telephone,
        ...(numPlate && numPlate.length <= 20 && { numPlate }),
      });
      setCustomers((current) => [...current, created]);
      return created.id;
    } catch (error) {
      console.error("Customer was not linked to the bill:", error);
      return null;
    }
  };

  const checkCustomerDetails = async () => {
    if (
      customerName.trim() &&
      (customerTelephone.trim() || customerNumPlate.trim())
    ) {
      return true;
    }
    await showDialog({
      type: "error",
      title: "Missing Fields",
      message:
        "Please enter the customer name, and a mobile number or vehicle number.",
    });
    return false;
  };

  const getBillError = (data) =>
    [data?.message].flat().filter(Boolean).join("\n") ||
    "Failed to create/update bill";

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
      price: Number(productToAdd.sellPrice),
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
    const updated = [...products];
    const product = updated[index];
    console.log("Updating product:", product, "Field:", field, "Value:", value);
    if (field === "discount") {
      product.discount = Number(value) || 0;
    } else if (field === "price") {
      product.price = Number(value) || 0;
    } else {
      updated[index][field] = Number(value) || 0;
    }
    setProducts(updated);
  };

  const handleDelete = async (index) => {
    const item = products[index];

    // If item has an ID, it exists in DB and should be deleted
    if (item.itemId) {
      try {
        await fetch(`${API_BASE_URL}/items/delete`, {
          method: "POST", // or "DELETE" based on your API
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ id: item.itemId }),
        });
      } catch (error) {
        console.error("Error deleting item from DB:", error);
        await showDialog({
          type: "error",
          title: "Delete Failed",
          message: "Failed to delete item from bill.",
        });
        return; // exit early if delete fails
      }
    }

    // Remove from UI list
    const updated = [...products];
    updated.splice(index, 1);
    setProducts(updated);
  };

  const handleServiceChange = (index, field, value) => {
    const updated = [...services];
    updated[index][field] =
      field === "price" || field === "discount" ? Number(value) || 0 : value;
    setServices(updated);
  };

  const handleDeleteService = (index) => {
    const updated = [...services];
    updated.splice(index, 1);
    setServices(updated);
  };

  const totalItemPrice = products.reduce(
    (sum, i) => sum + (i.price || 0) * (i.quantity || 0),
    0
  );
  const itemDiscount = products.reduce(
    (sum, i) => sum + (i.discount || 0) * (i.quantity || 0),
    0
  );
  const finalItemPrice = totalItemPrice - itemDiscount;

  const totalServicePrice = services.reduce(
    (sum, s) => sum + (s.price || 0),
    0
  );
  const totalServiceDiscount = services.reduce(
    (sum, s) => sum + (s.discount || 0),
    0
  );
  const finalServicePrice = totalServicePrice - totalServiceDiscount;

  const totalBill = finalItemPrice + finalServicePrice;
  const finalBill = totalBill - parseFloat(discount || 0);

  const saveBill = async () => {
    if (!(await checkCustomerDetails())) return;

    try {
      const jobCardId = jobcard?.id || holdbill?.jobCard?.id || null;
      console.log("Job Card ID:", jobCardId);

      const customerId = await resolveCustomerId();

      // 1. Create/Update bill
      const billRes = await fetch(`${API_BASE_URL}/bills/upsert`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          id: bill?.id || undefined,
          customerName,
          customerTelephone,
          customerNumPlate,
          customerId,
          // Wholesale prices come with the billing phase; until then every
          // bill here uses the retail price
          saleType: "RETAIL",
          jobCardId: jobCardId || null,
          branchId: 1,
          discount: parseFloat(discount) || 0,
        }),
      });

      const billData = await billRes.json();
      if (!billRes.ok) throw new Error(getBillError(billData));
      const billId = parseInt(billData.id);
      setBillId(billId); // Update state with new bill ID
      // 2. Upsert items
      for (const product of products) {
        await fetch(`${API_BASE_URL}/items/upsert`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            id: product.itemId || undefined,
            billId,
            inventoryId: product.inventoryId,
            quantity: product.quantity,
            unitPrice: product.price - product.discount,
          }),
        });
      }

      // 3. Upsert each service/job
      for (const service of services) {
        const job =
          jobcard?.jobs?.find((j) => j.id === service.id) ||
          bill?.jobCard?.jobs?.find((j) => j.id === service.id);
        if (!job) continue;

        await fetch(`${API_BASE_URL}/jobs/upsert`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            jobCardId: jobCardId,
            id: job.id,
            title: job.title,
            employeeId: job.employee.id,
            startTime: job.startTime,
            expectedEndTime: job.expectedEndTime,
            endTime: job.endTime,
            charge: service.price, // updated price
          }),
        });
      }

      // 4. Finalize the bill
      const finalizeRes = await fetch(`${API_BASE_URL}/bills/finalize`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: billId }),
      });

      if (!finalizeRes.ok) throw new Error("Failed to finalize bill");

      // 5. Complete jobcard

      if (jobCardId) {
        await fetch(`${API_BASE_URL}/jobcards/complete`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ id: jobCardId }),
        });
      }

      await showDialog({
        type: "info",
        message: "Bill saved successfully!",
      });
      resetForm();

      return billId; // Return the new bill ID for further use
    } catch (error) {
      console.error("Save error:", error);
      await showDialog({
        type: "error",
        title: "Error",
        message: error.message || "Error saving bill. Please try again.",
      });
    }
  };

  const holdBill = async () => {
    if (!(await checkCustomerDetails())) return;

    try {
      const customerId = await resolveCustomerId();

      // 1. Create/Update bill
      const billRes = await fetch(`${API_BASE_URL}/bills/upsert`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          id: bill?.id || undefined,
          customerName,
          customerTelephone,
          customerNumPlate,
          customerId,
          // Wholesale prices come with the billing phase; until then every
          // bill here uses the retail price
          saleType: "RETAIL",
          jobCardId: jobcard?.id || bill?.jobCard?.id || null,
          branchId: 1,
          discount: discount || "0.00",
        }),
      });

      const billData = await billRes.json();
      if (!billRes.ok) throw new Error(getBillError(billData));
      const billId = parseInt(billData.id);

      // 2. Upsert items
      for (const product of products) {
        await fetch(`${API_BASE_URL}/items/upsert`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            id: product.itemId || undefined,
            billId,
            inventoryId: product.inventoryId,
            quantity: product.quantity,
            unitPrice: product.price - product.discount,
          }),
        });
      }

      // 3. Upsert each job (without finalizing)
      for (const service of services) {
        const job =
          jobcard?.jobs?.find((j) => j.id === service.id) ||
          bill?.jobCard?.jobs?.find((j) => j.id === service.id);
        if (!job) continue;

        await fetch(`${API_BASE_URL}/jobs/upsert`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            jobCardId: jobCardId,
            id: job.id,
            title: job.title,
            employeeId: job.employee.id,
            startTime: job.startTime,
            expectedEndTime: job.expectedEndTime,
            endTime: job.endTime,
            charge: service.price,
            // Updated charge
          }),
        });
      }

      await showDialog({
        type: "info",
        message: "Bill held successfully!",
      });
      resetForm();
    } catch (error) {
      console.error("Hold error:", error);
      await showDialog({
        type: "error",
        title: "Error",
        message: error.message || "Error holding bill. Please try again.",
      });
    }
  };

  const handleSave = () => runOnce(saveBill);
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

  const handlePrintAndSave = async () => {
    const billId = await handleSave();
    // Not saved: stay here so the bill is not lost
    if (!billId) return;
    console.log("Bill ID for printing:", billId);
    navigate("/history/show", {
      state: {
        billid: billId,
        autoprint: true, // Set to true to trigger auto-print
      },
    });
  };

  return (
    <div className="billing">
      <div className="billing-layout">
      <div className="billing-main">
        {/* Customer Info */}
        <section className="billing-panel billing-customer" aria-label="Customer details">
          <div className="billing-field billing-customer-search">
            <label className="billing-label" htmlFor="billing-customer-name">
              Customer Name:
              {linkedCustomer && (
                <span className="billing-linked"> Saved customer</span>
              )}
            </label>
            <Autocomplete
              id="billing-customer-name"
              disablePortal
              freeSolo
              disableClearable
              clearOnBlur={false}
              options={customerMatches}
              filterOptions={(matchingOptions) => matchingOptions}
              getOptionLabel={(option) =>
                typeof option === "string" ? option : getCustomerLabel(option)
              }
              getOptionKey={(option) => option.id}
              value={null}
              inputValue={customerName}
              open={customerListOpen && customerMatches.length > 0}
              onClose={() => setCustomerListOpen(false)}
              onInputChange={(event, value, reason) => {
                if (reason === "input") handleCustomerNameInput(value);
              }}
              onChange={(event, newValue) => {
                // Enter on typed text gives plain text; keep it as a new name
                if (newValue && typeof newValue !== "string") {
                  handleSelectCustomer(newValue);
                }
              }}
              renderInput={(params) => (
                <div ref={params.InputProps.ref}>
                  <input
                    {...params.inputProps}
                    type="text"
                    className="billing-input"
                    placeholder="Enter Customer Name"
                  />
                </div>
              )}
            />
          </div>
          <div className="billing-field">
            <label className="billing-label" htmlFor="billing-vehicle-number"> Vehicle Number :</label>
            <input
              id="billing-vehicle-number"
              type="text"
              className="billing-input"
              placeholder="Enter Number Plate"
              value={customerNumPlate}
              onChange={(e) => setNumberPlate(e.target.value.toUpperCase())}
            />
          </div>
          <div className="billing-field">
            <label className="billing-label" htmlFor="billing-mobile-number">Mobile Number:</label>
            <input
              id="billing-mobile-number"
              type="text"
              className="billing-input"
              placeholder="Enter Mobile Number"
              value={customerTelephone}
              onChange={(e) => {
                // The phone number identifies the customer
                setCustomerTelephone(e.target.value);
                setLinkedCustomer(null);
              }}
            />
          </div>
        </section>

        {/* Product Section */}
        <section className="billing-panel" aria-label="Items">
          <div className="billing-search">
            <Autocomplete
              disablePortal
              freeSolo={false}
              options={filteredOptions}
              filterOptions={(matchingOptions) => matchingOptions}
              getOptionLabel={(item) => {
                if (!item?.product) return "";
                const { product, sellPrice } = item;
                return `${product.barCode} - ${product.name} - Rs.${sellPrice} - ${product.brand}`;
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
                <th scope="col" className="is-num">Unit Price</th>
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
                  <td className="is-name">{item.name}</td>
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
                    {(
                      (item.price || 0) * (item.quantity || 0) -
                      (item.discount || 0) * (item.quantity || 0)
                    ).toFixed(2)}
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
                { length: Math.max(0, MIN_ITEM_ROWS - products.length) },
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
            <div>Total Item Price: <span className="num">Rs.{totalItemPrice.toFixed(2)}</span></div>
            <div>Discount: <span className="num">Rs.{itemDiscount.toFixed(2)}</span></div>
            <div>
              <strong>Final Item Price: <span className="num">Rs.{finalItemPrice.toFixed(2)}</span></strong>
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
              <div>Total Service Price: <span className="num">Rs.{totalServicePrice.toFixed(2)}</span></div>
              <div>Discount: <span className="num">Rs.{totalServiceDiscount.toFixed(2)}</span></div>
              <div>
                <strong>
                  Final Service Price: <span className="num">Rs.{finalServicePrice.toFixed(2)}</span>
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
            <span className="num">Rs.{totalBill.toFixed(2)}</span>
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
            <strong className="billing-final-value">Rs.{finalBill.toFixed(2)}</strong>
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
    </div>
  );
}

export default Billing;
