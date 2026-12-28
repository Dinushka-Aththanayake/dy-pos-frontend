import { useRef, useState } from "react";
import "./NewInventory.css";
import DeleteIcon from "@mui/icons-material/Delete";
import { useNavigate } from "react-router-dom";
import { showDialog } from "../../../../dialogs";
import { parseMoney, postJson } from "../../../../posApi";

const NewInventory = () => {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  // Locks at once; the disabled button only appears after the next redraw
  const savingRef = useRef(false);
  const [inventories, setInventories] = useState([
    {
      barcode: "",
      buyPrice: "",
      sellPrice: "",
      wholesalePrice: "",
      quantity: "",
      supplierName: "",
      supplierPhone: "",
    },
  ]);

  const handleChange = (index, field, value) => {
    const updated = [...inventories];
    updated[index][field] = value;
    setInventories(updated);
  };

  const addInventoryRow = () => {
    setInventories([
      ...inventories,
      {
        barcode: "",
        buyPrice: "",
        sellPrice: "",
        wholesalePrice: "",
        quantity: "",
        supplierName: "",
        supplierPhone: "",
      },
    ]);
  };

  const deleteInventoryRow = (index) => {
    const updated = [...inventories];
    updated.splice(index, 1);
    setInventories(updated);
  };

  const cancelInventories = () => {
    setInventories([
      {
        barcode: "",
        buyPrice: "",
        sellPrice: "",
        wholesalePrice: "",
        quantity: "",
        supplierName: "",
        supplierPhone: "",
      },
    ]);
    navigate("/inventory");
  };

  const saveInventories = async () => {
    if (savingRef.current) return;

    // Check every row before saving the first one
    const badRow = inventories.findIndex(
      (item) => parseMoney(item.wholesalePrice) === undefined
    );
    if (badRow !== -1) {
      await showDialog({
        type: "error",
        title: "Check the details",
        message: `Row ${badRow + 1}: enter a valid wholesale price, or leave it empty to use the retail price.`,
      });
      return;
    }

    savingRef.current = true;
    setSaving(true);
    const unsaved = [...inventories];
    try {
      while (unsaved.length > 0) {
        const item = unsaved[0];
        const sellPrice = parseFloat(item.sellPrice);
        await postJson("/inventories/create", {
          barCode: parseInt(item.barcode),
          buyPrice: parseFloat(item.buyPrice),
          sellPrice,
          // Empty wholesale price: save the retail price as the wholesale price
          wholesaleSellPrice: parseMoney(item.wholesalePrice) ?? sellPrice,
          supplierName: item.supplierName,
          supplierTelephone: item.supplierPhone,
          buyQuantity: parseFloat(item.quantity),
          branchId: 1,
        });
        unsaved.shift();
      }

      await showDialog({
        type: "info",
        message: "Inventories saved successfully!",
      });
      cancelInventories();
    } catch (error) {
      console.error("Error saving inventories:", error);
      const savedCount = inventories.length - unsaved.length;
      // Keep only the unsaved rows, so saving again does not add stock twice
      setInventories(unsaved);
      savingRef.current = false;
      setSaving(false);
      await showDialog({
        type: "error",
        title: "Save Failed",
        message: [
          savedCount > 0 &&
            `${savedCount} row(s) were saved and removed from this list.`,
          `Barcode ${unsaved[0].barcode || "(empty)"} was not saved:`,
          error.message,
          error.status === 0 &&
            "Check the Inventory list before saving it again, because the server may have saved it.",
        ]
          .filter(Boolean)
          .join("\n"),
      });
    }
  };

  return (
    <div>
      <h2 style={{ color: "rgb(0, 51, 102)", marginBottom: "10px" }}>
        New Inventories
      </h2>
      <div
        className="new-inventory-container"
        style={{
          marginTop: "20px",
          overflowX: "auto",
          borderRadius: "10px",
          border: "1px solid #d0e1f9",
          backgroundColor: "#f4faff",
          boxShadow: "0px 4px 8px rgba(0, 123, 255, 0.1)",
          padding: "0",
          width: "100%",
        }}
      >
        <fieldset className="new-inventory-fieldset" disabled={saving}>
        <table
          className="inventory-table"
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontFamily: "Arial, sans-serif",
            color: "#003366",
          }}
        >
          <thead style={{ backgroundColor: "#cce5ff", textAlign: "left" }}>
            <tr>
              <th>Barcode</th>
              <th>Buy Price</th>
              <th>Sell Price</th>
              <th>Wholesale Price</th>
              <th>Quantity</th>
              <th>Supplier Name</th>
              <th>Supplier Phone</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {inventories.map((item, index) => (
              <tr key={index} style={{ backgroundColor: "#e6f2ff" }}>
                <td>
                  <input
                    className="newinventory-input"
                    type="number"
                    value={item.barcode}
                    onChange={(e) =>
                      handleChange(index, "barcode", e.target.value)
                    }
                    min="0"
                  />
                </td>
                <td>
                  <div className="input-wrapper">
                    <span className="prefix">Rs.</span>
                    <input
                      className="newinventory-input"
                      type="number"
                      value={item.buyPrice}
                      onChange={(e) =>
                        handleChange(index, "buyPrice", e.target.value)
                      }
                      min="0"
                    />
                  </div>
                </td>
                <td>
                  <div className="input-wrapper">
                    <span className="prefix">Rs.</span>
                    <input
                      className="newinventory-input"
                      type="number"
                      value={item.sellPrice}
                      onChange={(e) =>
                        handleChange(index, "sellPrice", e.target.value)
                      }
                      min="0"
                    />
                  </div>
                </td>
                <td>
                  <div className="input-wrapper">
                    <span className="prefix">Rs.</span>
                    <input
                      className="newinventory-input"
                      type="text"
                      inputMode="decimal"
                      placeholder="Retail price"
                      title="Leave empty to use the retail price"
                      value={item.wholesalePrice}
                      onChange={(e) =>
                        handleChange(index, "wholesalePrice", e.target.value)
                      }
                    />
                  </div>
                </td>
                <td>
                  <input
                    className="newinventory-input"
                    type="number"
                    value={item.quantity}
                    onChange={(e) =>
                      handleChange(index, "quantity", e.target.value)
                    }
                  />
                </td>
                <td>
                  <input
                    className="newinventory-input"
                    type="text"
                    value={item.supplierName}
                    onChange={(e) =>
                      handleChange(index, "supplierName", e.target.value)
                    }
                  />
                </td>
                <td>
                  <input
                    className="newinventory-input"
                    type="text"
                    value={item.supplierPhone}
                    onChange={(e) =>
                      handleChange(index, "supplierPhone", e.target.value)
                    }
                  />
                </td>
                <td className="delete-cell">
                  <DeleteIcon
                    className="delete-icon"
                    onClick={() => !saving && deleteInventoryRow(index)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </fieldset>

        <div className="inventory-button-group">
          <button onClick={addInventoryRow} className="add-btn3" disabled={saving}>
            Add Row
          </button>
          <button onClick={saveInventories} className="save-btn3" disabled={saving}>
            {saving ? "Saving..." : "Save"}
          </button>
          <button onClick={cancelInventories} className="cancel-btn3" disabled={saving}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

export default NewInventory;
