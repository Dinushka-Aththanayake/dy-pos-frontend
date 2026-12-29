import React, { useState, useEffect, useRef } from "react";
import "./History.css";
import { useNavigate } from "react-router-dom";
import { div } from "framer-motion/client";
import { formatDateToISO } from "../../../utils";
import { BILL_STATUS_LABELS, toSriLankaDay } from "../../../billHelpers";
import { getJson } from "../../../posApi";
import LoadError from "../LoadError/LoadError";

// Utility for showing dialogs
const showDialog = async (options) => {
  if (window.electronAPI && window.electronAPI.showMessageBox) {
    await window.electronAPI.showMessageBox(options);
  } else {
    window.alert(options.message || options.title || '');
  }
};

function History() {
  const navigate = useNavigate();
  const [bills, setBills] = useState([]);
  const [searchParams, setSearchParams] = useState({
    id: "",
    customerNumPlate: "",
    finalizedAfter: "",
    finalizedBefore: "",
  });
  const [searchTriggered, setSearchTriggered] = useState(false);
  const [totalSearchedBillsPrice, setTotalSearchedBillsPrice] = useState(0);
  const [loadError, setLoadError] = useState("");
  // A search stops the first load, so its late reply cannot replace the result
  const firstLoadRef = useRef(null);

  // Fetch all bills on initial load
  useEffect(() => {
    const controller = new AbortController();
    firstLoadRef.current = controller;
    getJson("/bills/search", { signal: controller.signal })
      .then((data) => setBills(Array.isArray(data) ? data : []))
      .catch((error) => {
        if (controller.signal.aborted) return;
        setLoadError(`Bills not loaded: ${error.message}`);
      });
    return () => controller.abort();
  }, []);

  // Handle form input change
  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setSearchParams((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // Total calculation for one bill
  const calculateTotal = (bill) => {
    const itemTotal =
      bill.items?.reduce(
        (sum, item) => sum + parseFloat(item.unitPrice) * item.quantity,
        0
      ) || 0;
    const jobCardTotal =
      bill.jobCard?.jobs?.reduce(
        (sum, job) => sum + parseFloat(job.charge),
        0
      ) || 0;
    return itemTotal + jobCardTotal - bill.discount;
  };

  // Total of all searched bills
  const calculateAllBillsTotal = (bills) => {
    return bills.reduce((sum, bill) => sum + calculateTotal(bill), 0);
  };

  // Handle Search with query parameters
  const handleSearch = async () => {
    firstLoadRef.current?.abort();
    setLoadError("");
    try {
      const params = new URLSearchParams();

      if (searchParams.id.trim() !== "") {
        params.append("id", searchParams.id.trim());
      }

      if (searchParams.customerNumPlate.trim() !== "") {
        params.append(
          "customerNumPlate",
          searchParams.customerNumPlate.trim().toUpperCase()
        );
      }

      if (searchParams.finalizedAfter) {
        params.append("finalizedAfter", formatDateToISO(searchParams.finalizedAfter, "00:00"));
      }

      if (searchParams.finalizedBefore) {
        params.append("finalizedBefore", formatDateToISO(searchParams.finalizedBefore, "23:59"));
      }

      const data = await getJson(`/bills/search?${params.toString()}`);
      const found = Array.isArray(data) ? data : [];
      setBills(found);
      setSearchTriggered(true);
      setTotalSearchedBillsPrice(calculateAllBillsTotal(found));
    } catch (error) {
      setBills([]);
      setSearchTriggered(false);
      setLoadError(`Bills not loaded: ${error.message}`);
    }
  };

  return (
    <div>
      

      <div style={{ display: "flex", gap: "10px",flexDirection:"row" }}>
        
        <div className="sales-report-container" style={{flex: 3, }}>
          <h2 style={{ color: "rgb(0, 51, 102)",marginBottom:"10px", }}>Bill History</h2>
          <div className="sales-filter-section">
            <input
              type="number"
              name="id"
              placeholder="Reference Number.."
              className="searchbar"
              value={searchParams.id}
              onChange={handleInputChange}
              min="0"
            />
            <input
              type="text"
              name="customerNumPlate"
              placeholder="Number Plate"
              className="searchbar"
              value={searchParams.customerNumPlate.toUpperCase()}
              onChange={handleInputChange}
            />
            <input
              type="date"
              name="finalizedAfter"
              className="date-picker"
              value={searchParams.finalizedAfter}
              onChange={handleInputChange}
            />
            <input
              type="date"
              name="finalizedBefore"
              className="date-picker"
              value={searchParams.finalizedBefore}
              onChange={handleInputChange}
            />
            <button className="searchbutton" onClick={handleSearch}>
              Search
            </button>
          </div>

          <div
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
              className="sales-table"
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontFamily: "Arial, sans-serif",
                color: "#003366",
              }}
            >
              <thead style={{ backgroundColor: "#cce5ff", textAlign: "left" }}>
                <tr>
                  <th>#</th>
                  <th>Vehicle Number</th>
                  <th>Customer Name</th>
                  <th>Mobile Number</th>
                  <th>Total Price (Rs)</th>
                  <th>Paid (Rs)</th>
                  <th>Remaining (Rs)</th>
                  <th>Due Date</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {bills.length === 0 ? (
                  <tr>
                    <td
                      colSpan="11"
                      style={{ textAlign: "center", padding: "10px" }}
                    >
                      {loadError ? (
                        <LoadError message={loadError} onRetry={handleSearch} />
                      ) : (
                        "No bills found."
                      )}
                    </td>
                  </tr>
                ) : (
                  bills.map((bill) => (
                    <tr key={bill.id}>
                      <td>{bill.id}</td>
                      <td>{bill.customerNumPlate || "-"}</td>
                      <td>{bill.customerName || "-"}</td>
                      <td>{bill.customerTelephone || "-"}</td>
                      <td>
                        {bill.finalized
                          ? Number(bill.totalAmount).toFixed(2)
                          : calculateTotal(bill).toFixed(2)}
                      </td>
                      {/* Bills on hold have no payment yet */}
                      <td>
                        {bill.finalized
                          ? Number(bill.paidAmount).toFixed(2)
                          : "-"}
                      </td>
                      <td>
                        {bill.finalized
                          ? Number(bill.remainingAmount).toFixed(2)
                          : "-"}
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {bill.finalized &&
                        bill.remainingAmount > 0 &&
                        bill.dueDate
                          ? toSriLankaDay(bill.dueDate)
                          : "-"}
                      </td>
                      <td>
                        {BILL_STATUS_LABELS[bill.paymentStatus] ||
                          bill.paymentStatus}
                        {bill.isOverdue && (
                          <span className="history-overdue">Overdue</span>
                        )}
                      </td>
                      <td>
                        {bill.finalized
                          ? new Date(bill.finalized).toLocaleDateString()
                          : "-"}
                      </td>
                      <td>
                        <button
                          className="see-more-button"
                          style={{
                            backgroundColor: "#007bff",
                            color: "white",
                            border: "none",
                            padding: "5px 10px",
                            borderRadius: "5px",
                            cursor: "pointer",
                          }}
                          onClick={() =>
                            navigate("show", {
                              state: { billid:bill.id, autoprint: false },
                            })
                          }
                        >
                          See more
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {searchTriggered && (
          <div
            className="sales-report-container"
            style={{ maxHeight: "300px" }}
          >
            <p>
              <strong>Total Bills Price:</strong>
            </p>
            <p>Rs. {totalSearchedBillsPrice.toFixed(2)}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default History;
