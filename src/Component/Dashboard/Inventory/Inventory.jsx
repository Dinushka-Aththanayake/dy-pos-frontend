import "./Inventory.css";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { formatDateToLocalString } from "../../../utils";
import { showConfirm, showDialog } from "../../../dialogs";
import {
  getJson,
  isAdmin,
  parseMoney,
  parseWholeNumber,
  postJson,
} from "../../../posApi";

const toFormValues = (item) => ({
  buyPrice: String(item.buyPrice ?? ""),
  sellPrice: String(item.sellPrice ?? ""),
  wholesaleSellPrice:
    item.wholesaleSellPrice == null ? "" : String(item.wholesaleSellPrice),
  buyQuantity: String(item.buyQuantity ?? ""),
  remainingQuantity: String(item.remainingQuantity ?? ""),
  supplierName: item.supplierName ?? "",
  supplierTelephone: item.supplierTelephone ?? "",
  branchId: String(item.branch?.id ?? ""),
});

const getSoldQuantity = (item) =>
  Number((Number(item.buyQuantity) - Number(item.remainingQuantity)).toFixed(2));

// Compares the form with the saved batch. Returns only the changed fields, or
// the first problem found.
const readChanges = (item, form) => {
  const saved = toFormValues(item);
  const changes = {};

  const prices = [
    ["buyPrice", "buy price"],
    ["sellPrice", "sell price"],
    ["wholesaleSellPrice", "wholesale price"],
  ];
  for (const [field, label] of prices) {
    if (form[field] === saved[field]) continue;
    const value = parseMoney(form[field]);
    if (value === undefined || (value === null && field !== "wholesaleSellPrice")) {
      return { problem: `Enter a valid ${label}, with up to 2 decimal places.` };
    }
    const savedValue = item[field] == null ? null : Number(item[field]);
    if (value !== savedValue) changes[field] = value;
  }

  for (const [field, label] of [
    ["buyQuantity", "added quantity"],
    ["remainingQuantity", "remaining quantity"],
  ]) {
    if (form[field] === saved[field]) continue;
    const value = parseWholeNumber(form[field]);
    if (value == null) {
      return { problem: `Enter a whole number, 0 or more, for the ${label}.` };
    }
    if (value !== Number(item[field])) changes[field] = value;
  }

  // Contract 4.4: when only the added quantity changes, the server keeps the sold quantity
  if (changes.buyQuantity !== undefined && changes.remainingQuantity === undefined) {
    const sold = getSoldQuantity(item);
    if (changes.buyQuantity < sold) {
      return {
        problem: `${sold} already sold, so the added quantity cannot be less than ${sold}.`,
      };
    }
  } else if (changes.remainingQuantity !== undefined) {
    const added = changes.buyQuantity ?? Number(item.buyQuantity);
    if (changes.remainingQuantity > added) {
      return {
        problem: `The remaining quantity cannot be more than the added quantity (${added}).`,
      };
    }
  }

  for (const field of ["supplierName", "supplierTelephone"]) {
    const value = form[field].trim();
    if (value !== saved[field].trim()) changes[field] = value || null;
  }

  if (form.branchId !== saved.branchId) changes.branchId = Number(form.branchId);

  return { changes };
};

function Inventory() {
  const Navigate= useNavigate();
  const [branchFilter, setBranchFilter] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [inventory, setInventory] = useState([]);
  const [selectedItem, setSelectedItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  // form is null while the panel is read-only
  const [form, setForm] = useState(null);
  const [branches, setBranches] = useState([]);
  const [busy, setBusy] = useState(false);
  const admin = isAdmin();

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    getJson("/inventories/search", { signal: controller.signal })
      .then((data) => {
        setInventory(Array.isArray(data) ? data : []);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err.message);
        setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const result = form && selectedItem ? readChanges(selectedItem, form) : null;
  const hasChanges = Boolean(
    result && (result.problem || Object.keys(result.changes).length > 0)
  );
  const onlyAddedQtyChanged =
    result?.changes?.buyQuantity !== undefined &&
    result.changes.remainingQuantity === undefined;

  const showItem = (item) => {
    setSelectedItem(item);
    setInventory((prev) => prev.map((row) => (row.id === item.id ? item : row)));
  };

  const confirmDiscard = async () =>
    !hasChanges ||
    showConfirm({
      title: "Discard changes",
      message: "Discard the changes you have not saved?",
    });

  const handleSelect = async (item) => {
    if (busy || item.id === selectedItem?.id) return;
    if (!(await confirmDiscard())) return;
    setForm(null);
    setSelectedItem(item);
  };

  const handleEdit = async () => {
    setBusy(true);
    try {
      // Stock may have been sold since the list was loaded, so read it again
      const [batches, branchList] = await Promise.all([
        getJson(`/inventories/search?barCode=${selectedItem.product.barCode}`),
        getJson("/branches/findAll"),
      ]);
      const latest = Array.isArray(batches)
        ? batches.find((batch) => batch.id === selectedItem.id)
        : null;
      if (!latest) throw new Error("This stock record was not found on the server.");
      setBranches(Array.isArray(branchList) ? branchList : []);
      showItem(latest);
      setForm(toFormValues(latest));
    } catch (err) {
      await showDialog({ type: "error", title: "Edit Failed", message: err.message });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelEdit = async () => {
    if (await confirmDiscard()) setForm(null);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form || busy) return;
    setBusy(true);
    try {
      if (result.problem) {
        await showDialog({
          type: "error",
          title: "Check the details",
          message: result.problem,
        });
        return;
      }
      if (
        result.changes.buyPrice !== undefined &&
        !(await showConfirm({
          title: "Change buy price",
          message:
            "Changing the buy price also changes the profit in the Sales report for items already sold from this stock. Continue?",
        }))
      ) {
        return;
      }
      const updated = await postJson("/inventories/update", {
        id: selectedItem.id,
        ...result.changes,
      });
      showItem({ ...selectedItem, ...updated });
      setForm(null);
      await showDialog({ type: "info", message: "Stock updated successfully!" });
    } catch (err) {
      await showDialog({ type: "error", title: "Update Failed", message: err.message });
    } finally {
      setBusy(false);
    }
  };

  // Read-only text normally, or the form value while editing
  const editable = (field, text) => ({
    type: "text",
    id: `inventory-${field}`,
    value: form ? form[field] : text,
    readOnly: !form,
    disabled: Boolean(form) && busy,
    onChange: (e) => setForm((prev) => ({ ...prev, [field]: e.target.value })),
  });

  // Filtered inventory based on search and branch selection
  const filteredInventory = inventory.filter((item) => {
    const matchesSearch =
      item.product.barCode.toString().includes(searchTerm) ||
      item.product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.id.toString().includes(searchTerm);

    const matchesBranch =
      branchFilter === "All" || item.branch.name === branchFilter;

    return matchesSearch && matchesBranch;
  });

  return (
    <div style={{backgroundColor:"#eff5fd",padding:"20px"}}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          marginBottom: "10px",
        }}
      >
        <h2 style={{ color: "rgb(0, 51, 102)", marginBottom: "10px" }}>
          Inventory
        </h2>
        <button
            className="createnewinventory-btn"
            style={{ padding: "10px",  backgroundColor:"#4682b4",
              color:"white"
             }}
             onClick={() => Navigate("new")}
          >
            Create Inventory
          </button>
      </div>
    
    <div className="inventory-container">
      {/* Inventory Header */}

      <div className="inventory-content">
        <div className="part1">
          <div className="filter-section11" style={{display:"flex"}}>
            <input
              type="text"
              placeholder="Search by Code or Name or Reference Id ..."
              className="search-input1"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            
            <button className="search-button">Search</button>
            
          </div>

          {/* Table Section */}
          <div
            className="table-section"
            style={{
              marginTop: "20px",
              overflowX: "auto",
              borderRadius: "10px",
              border: "1px solid #d0e1f9",
              backgroundColor: "#f4faff",
              boxShadow: "0px 4px 8px rgba(0, 123, 255, 0.1)",
              padding: "0",
            }}
          >
            <table
              className="inventory-table"
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontFamily: "Arial, sans-serif",
                color: "#003366",
              }}
            >
              <thead
                style={{
                  backgroundColor: "#cce5ff",
                  textAlign: "left",
                }}
              >
                <tr>
                  <th>Ref</th>
                  <th>Barcode</th>
                  <th>Name</th>
                  <th>Price</th>
                  <th>Wholesale</th>
                  <th>Rem Qnty</th>
                  <th>Branch</th>
                </tr>
              </thead>
              <tbody>
                {(loading || error || filteredInventory.length === 0) && (
                  <tr>
                    <td colSpan={7} className="inventory-message">
                      {loading && "Loading inventory..."}
                      {!loading && error && (
                        <span role="alert">
                          {error}{" "}
                          <button
                            type="button"
                            onClick={() => setReloadKey((key) => key + 1)}
                          >
                            Try again
                          </button>
                        </span>
                      )}
                      {!loading &&
                        !error &&
                        (inventory.length === 0
                          ? "No stock yet."
                          : "No stock matches this search.")}
                    </td>
                  </tr>
                )}
                {filteredInventory.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => handleSelect(item)}
                    className="clickable-row"
                    style={{ backgroundColor: "#e6f2ff" }}
                  >
                    <td>{item.id}</td>
                    <td>{item.product.barCode}</td>
                    <td>{item.product.name}</td>
                    <td>{`Rs. ${item.sellPrice}`}</td>
                    <td>
                      {item.wholesaleSellPrice == null ? (
                        <span className="inventory-muted">Uses retail price</span>
                      ) : (
                        `Rs. ${Number(item.wholesaleSellPrice).toFixed(2)}`
                      )}
                    </td>
                    <td>{item.remainingQuantity}</td>
                    <td>{item.branch.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Form Section */}
        {selectedItem && (
        <div className="form-section-inventory">
          <div className="image-placeholder">Image</div>
          <form className="inventory-form" onSubmit={handleSave}>
            <div className="form-group11">
              <label>Barcode:</label>
              <input
                type="text"
                value={selectedItem?.product.barCode || ""}
                readOnly
              />
            </div>
            <div className="form-group11">
              <label htmlFor="inventory-buyPrice">Buy Price:</label>
              <input {...editable("buyPrice", `Rs. ${selectedItem.buyPrice}`)} />
            </div>
            <div className="form-group11">
              <label htmlFor="inventory-sellPrice">Sell Price:</label>
              <input {...editable("sellPrice", `Rs. ${selectedItem.sellPrice}`)} />
            </div>
            <div className="form-group11">
              <label htmlFor="inventory-wholesaleSellPrice">Wholesale Price:</label>
              <input
                {...editable(
                  "wholesaleSellPrice",
                  selectedItem.wholesaleSellPrice == null
                    ? "Not set, uses retail price"
                    : `Rs. ${Number(selectedItem.wholesaleSellPrice).toFixed(2)}`
                )}
                placeholder="Empty uses the retail price"
              />
            </div>
            <div className="form-group11">
              <label>Added Date:</label>
              <input
                type="text"
                value={
                  selectedItem?.created
                    ? formatDateToLocalString(new Date(selectedItem.created))
                    : ""
                }
                readOnly
              />
            </div>
            <div className="form-group11">
              <label htmlFor="inventory-remainingQuantity">Rem Qty:</label>
              <input {...editable("remainingQuantity", selectedItem.remainingQuantity ?? "")} />
            </div>
            <div className="form-group11">
              <label htmlFor="inventory-buyQuantity">Added Qty:</label>
              <input {...editable("buyQuantity", selectedItem.buyQuantity ?? "")} />
              {onlyAddedQtyChanged && (
                <small className="inventory-muted">
                  {`${getSoldQuantity(selectedItem)} sold. Rem Qty will become ${Number(
                    (result.changes.buyQuantity - getSoldQuantity(selectedItem)).toFixed(2)
                  )}.`}
                </small>
              )}
            </div>
            <div className="form-group11">
              <label htmlFor="inventory-branchId">Branch:</label>
              {form ? (
                <select
                  id="inventory-branchId"
                  value={form.branchId}
                  disabled={busy}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, branchId: e.target.value }))
                  }
                >
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="inventory-branchId"
                  type="text"
                  value={selectedItem?.branch.name || ""}
                  readOnly
                />
              )}
            </div>
            <div className="form-group11">
              <label>Category:</label>
              <input
                type="text"
                value={selectedItem?.product.category || ""}
                readOnly
              />
            </div>
            <div className="form-group11">
              <label htmlFor="inventory-supplierName">Supplier Name:</label>
              <input {...editable("supplierName", selectedItem.supplierName || "")} />
            </div>
            <div className="form-group11">
              <label htmlFor="inventory-supplierTelephone">
                Supplier Mobile Number:
              </label>
              <input
                {...editable("supplierTelephone", selectedItem.supplierTelephone || "")}
              />
            </div>
            {admin && (
              <div className="inventory-edit-actions">
                {form ? (
                  <>
                    <button
                      key="cancel"
                      type="button"
                      className="inventory-edit-cancel"
                      onClick={handleCancelEdit}
                      disabled={busy}
                    >
                      Cancel
                    </button>
                    <button
                      key="save"
                      type="submit"
                      className="inventory-edit-btn"
                      disabled={busy || !hasChanges}
                    >
                      {busy ? "Saving..." : "Save"}
                    </button>
                  </>
                ) : (
                  <button
                    key="edit"
                    type="button"
                    className="inventory-edit-btn"
                    onClick={handleEdit}
                    disabled={busy}
                  >
                    {busy ? "Loading..." : "Edit"}
                  </button>
                )}
              </div>
            )}
          </form>
          
        </div>
        )}
      </div>
    </div>
    </div>
  );
}

export default Inventory;
