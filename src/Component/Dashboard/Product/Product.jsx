import { useState, useEffect, useRef } from "react";
import "./Product.css";
import TextField from "@mui/material/TextField";
import Autocomplete from "@mui/material/Autocomplete";

import { showConfirm, showDialog } from "../../../dialogs";
import { getJson, isAdmin, parseWholeNumber, postJson } from "../../../posApi";
import LoadError from "../LoadError/LoadError";

// The largest number the database can store as a barcode
const MAX_BARCODE = 2147483647;

function Product() {
  const [products, setProducts] = useState([]);
  // Barcode -> date of its first stock, used to show the newest product first
  const [firstStock, setFirstStock] = useState({});
  const [searchTerm, setSearchTerm] = useState("");
  const [barCode, setBarCode] = useState("");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [brand, setBrand] = useState("");
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [optionsError, setOptionsError] = useState("");
  const [saving, setSaving] = useState(false);
  // Locks at once; the disabled button only appears after the next redraw
  const savingRef = useRef(false);
  // null = the form creates a new product, otherwise it edits this product
  const [editingProduct, setEditingProduct] = useState(null);
  const admin = isAdmin();

  // Newest first. The server does not save when a product was added, so the
  // date of its first stock is used. A product without stock counts as new.
  const compareNewest = (a, b) => {
    const dateA = firstStock[a.barCode] ?? "9999";
    const dateB = firstStock[b.barCode] ?? "9999";
    if (dateA !== dateB) return dateA < dateB ? 1 : -1;
    return b.barCode - a.barCode;
  };

  const filterProduct = products
    .filter((product) => {
      const matchesSearch =
        product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        product.barCode.toString().includes(searchTerm);
      return matchesSearch;
    })
    .sort(compareNewest);

  const loadProducts = () => {
    setLoading(true);
    setLoadError("");
    Promise.all([
      getJson("/products/search"),
      // Only used for the order, so the list still shows without it
      getJson("/inventories/search").catch(() => []),
    ])
      .then(([data, stock]) => {
        const dates = {};
        (Array.isArray(stock) ? stock : []).forEach(({ product, created }) => {
          const first = dates[product.barCode];
          if (!first || created < first) dates[product.barCode] = created;
        });
        setFirstStock(dates);
        setProducts(Array.isArray(data) ? data : []);
      })
      .catch((error) => setLoadError(error.message))
      .finally(() => setLoading(false));
  };

  // The categories and brands that can be chosen in the form
  const loadOptions = () => {
    setOptionsError("");
    Promise.all([getJson("/products/categories"), getJson("/products/brands")])
      .then(([categoryList, brandList]) => {
        if (Array.isArray(categoryList)) setCategories(categoryList);
        if (Array.isArray(brandList)) setBrands(brandList);
      })
      .catch((error) =>
        setOptionsError(`Categories and brands not loaded: ${error.message}`)
      );
  };

  useEffect(() => {
    loadProducts();
    loadOptions();
  }, []);

  const fillForm = (product) => {
    setEditingProduct(product);
    setBarCode(product ? String(product.barCode) : "");
    setName(product?.name ?? "");
    setCategory(product?.category ?? "");
    setBrand(product?.brand ?? "");
  };

  // Only the changed fields. The barcode finds the product, so a changed
  // barcode is sent separately as newBarCode.
  const getProductChanges = () => {
    const changes = {};
    if (barCode.trim() !== String(editingProduct.barCode)) {
      changes.newBarCode = parseWholeNumber(barCode);
    }
    Object.entries({ name, category, brand }).forEach(([field, value]) => {
      if (value.trim() !== (editingProduct[field] ?? "").trim()) {
        changes[field] = value.trim();
      }
    });
    return changes;
  };

  const hasUnsaved = editingProduct
    ? Object.keys(getProductChanges()).length > 0
    : Boolean(barCode || name || category || brand);

  const switchForm = async (product) => {
    if (saving) return;
    if (product && product.barCode === editingProduct?.barCode) return;
    if (
      hasUnsaved &&
      !(await showConfirm({
        title: "Discard changes",
        message: "Discard the details you have not saved?",
      }))
    ) {
      return;
    }
    fillForm(product);
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (savingRef.current) return;
    if (!name.trim() || !category.trim() || !brand.trim()) {
      await showDialog({
        type: "error",
        title: "Missing Fields",
        message: "Name, category and brand cannot be empty.",
      });
      return;
    }
    const changes = getProductChanges();
    const { newBarCode } = changes;
    const barCodeChanged = "newBarCode" in changes;
    if (barCodeChanged && !(newBarCode >= 1 && newBarCode <= MAX_BARCODE)) {
      await showDialog({
        type: "error",
        title: "Check the barcode",
        message: `The barcode must be a whole number from 1 to ${MAX_BARCODE}.`,
      });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      if (barCodeChanged) {
        // Ask the server, because another user may have added this barcode.
        // It checks once more when saving.
        const matches = await getJson(`/products/search?barCode=${newBarCode}`);
        const usedBy = Array.isArray(matches)
          ? matches.find((product) => Number(product.barCode) === newBarCode)
          : null;
        if (usedBy) {
          await showDialog({
            type: "error",
            title: "Barcode already exists",
            message: `Barcode ${newBarCode} already exists. It is used by ${usedBy.name}.`,
          });
          return;
        }
        const confirmed = await showConfirm({
          title: "Change barcode",
          message: `Change the barcode from ${editingProduct.barCode} to ${newBarCode}? Its stock, old bills and reports will show the new barcode.`,
        });
        if (!confirmed) return;
      }
      const updated = await postJson("/products/update", {
        barCode: Number(editingProduct.barCode),
        ...changes,
      });
      const product = { ...editingProduct, ...updated };
      // Keep its place in the list when the barcode changes
      setFirstStock((prev) => ({
        ...prev,
        [product.barCode]: prev[editingProduct.barCode],
      }));
      setProducts((prev) =>
        prev.map((row) => (row.barCode === editingProduct.barCode ? product : row))
      );
      fillForm(product);
      // An older backend ignores newBarCode without an error
      if (barCodeChanged && Number(product.barCode) !== newBarCode) {
        throw new Error(
          "The barcode was not changed. The backend needs to be updated first."
        );
      }
      await showDialog({ type: "info", message: "Product updated successfully!" });
    } catch (error) {
      await showDialog({
        type: "error",
        title: "Update Failed",
        message: error.message,
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleConfirm = async (e) => {
    // Without this first, the page reloads and the typed details are lost
    e.preventDefault();
    if (savingRef.current) return;
    if (!barCode || !name || !category || !brand) {
      await showDialog({
        type: "error",
        title: "Missing Fields",
        message: "Please fill all required fields.",
      });
      return;
    }
    const newBarCode = parseWholeNumber(barCode);
    if (!(newBarCode >= 1 && newBarCode <= MAX_BARCODE)) {
      await showDialog({
        type: "error",
        title: "Check the barcode",
        message: `The barcode must be a whole number from 1 to ${MAX_BARCODE}.`,
      });
      return;
    }
    const requestData = { barCode: newBarCode, name, category, brand };
    savingRef.current = true;
    setSaving(true);
    try {
      await postJson("/products/create", requestData);
      await showDialog({
        type: "info",
        message: "Product created successfully!",
      });
      setBarCode("");
      setName("");
      setCategory("");
      setBrand("");
      loadProducts();
    } catch (error) {
      await showDialog({
        type: "error",
        title: "Create Failed",
        message: `The product was not created. ${error.message}`,
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div style={{ backgroundColor: "#eff5fd", padding: "20px" }}>
      <h2 style={{ color: "rgb(0, 51, 102)", marginBottom: "10px" }}>
        Products
      </h2>

      <div
        className="inventory-container"
        style={{ backgroundColor: "#eff5fd" }}
      >
        <div className="inventory-content">
          <div className="part1">
            <div
              className="filter-section"
              style={{ display: "flex", gap: "15px" }}
            >
              <input
                type="text"
                placeholder="Search by Code or Name..."
                className="search-input1"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ flex: 5 }}
              />
              <button className="search-button" style={{ flex: 1 }}>
                Search
              </button>
            </div>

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
                className="inventory-table1"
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
                    <th>Barcode</th>
                    <th>Name</th>
                    <th>Category</th>
                    <th>Brand</th>
                  </tr>
                </thead>
                <tbody>
                  {(loading || loadError || filterProduct.length === 0) && (
                    <tr>
                      <td colSpan={4} className="inventory-message">
                        {loading && "Loading products..."}
                        {!loading && loadError && (
                          <span role="alert">
                            {loadError}{" "}
                            <button type="button" onClick={loadProducts}>
                              Try again
                            </button>
                          </span>
                        )}
                        {!loading &&
                          !loadError &&
                          (products.length === 0
                            ? "No products yet."
                            : "No products match this search.")}
                      </td>
                    </tr>
                  )}
                  {filterProduct.map((item) => (
                    <tr
                      key={item.barCode}
                      onClick={admin ? () => switchForm(item) : undefined}
                      style={{
                        backgroundColor:
                          item.barCode === editingProduct?.barCode
                            ? "#b9dcff"
                            : "#e6f2ff",
                        cursor: admin ? "pointer" : undefined,
                      }}
                    >
                      <td>{item.barCode}</td>
                      <td>{item.name}</td>
                      <td>{item.category}</td>
                      <td>{item.brand}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="form-section-inventory">
            <div className="image-placeholder">Image</div>
            <form className="inventory-form">
              {admin && (
                <div className="product-form-head">
                  <strong>{editingProduct ? "Edit product" : "New product"}</strong>
                  {editingProduct ? (
                    <button
                      type="button"
                      className="inventory-edit-cancel"
                      disabled={saving}
                      onClick={() => switchForm(null)}
                    >
                      New product
                    </button>
                  ) : (
                    <small className="inventory-muted">
                      Click a product in the list to edit it.
                    </small>
                  )}
                </div>
              )}
              {optionsError && (
                <LoadError message={optionsError} onRetry={loadOptions} />
              )}
              <div className="form-group2">
                <label>Barcode:</label>
                <TextField
                  variant="outlined"
                  size="small"
                  value={barCode}
                  onChange={(e) => setBarCode(e.target.value)}
                  fullWidth
                  placeholder="Enter Barcode"
                />
              </div>
              <div className="form-group2">
                <label>Name:</label>
                <TextField
                  variant="outlined"
                  size="small"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  fullWidth
                  placeholder="Enter Name"
                />
              </div>
              <div className="form-group2">
                <Autocomplete
                  freeSolo
                  options={categories}
                  value={category}
                  onChange={(e, newValue) => setCategory(newValue || "")}
                  inputValue={category}
                  onInputChange={(e, newInputValue) =>
                    setCategory(newInputValue)
                  }
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Category"
                      variant="outlined"
                      size="small"
                      fullWidth
                    />
                  )}
                />
              </div>
              <div className="form-group2">
                <Autocomplete
                  freeSolo
                  options={brands}
                  value={brand}
                  onChange={(e, newValue) => setBrand(newValue || "")}
                  inputValue={brand}
                  onInputChange={(e, newInputValue) => setBrand(newInputValue)}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Brand"
                      variant="outlined"
                      size="small"
                      fullWidth
                    />
                  )}
                />
              </div>
              <button
                className="submit-btn"
                type="submit"
                onClick={editingProduct ? handleUpdate : handleConfirm}
                disabled={saving || Boolean(editingProduct && !hasUnsaved)}
                style={{ marginTop: "15px", float: "right" }}
              >
                {saving ? "Saving..." : editingProduct ? "Save" : "Create"}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Product;
