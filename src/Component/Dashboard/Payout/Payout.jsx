import React, { useState, useEffect } from "react";
import "./Payout.css";
import { formatDateToISO, formatDateToLocalString } from "../../../utils";
import { getJson, postJson } from "../../../posApi";
import { useEmployees } from "../../../useEmployees";
import LoadError from "../LoadError/LoadError";

// Utility for showing dialogs
const showDialog = async (options) => {
  if (window.electronAPI && window.electronAPI.showMessageBox) {
    await window.electronAPI.showMessageBox(options);
  } else {
    window.alert(options.message || options.title || "");
  }
};

function Payout() {
  const {
    employees: employee,
    employeesError,
    loadEmployees,
  } = useEmployees();
  const [fetchedPayouts, setfetchedPayouts] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [payout, setPayout] = useState({
    description: "",
    collectedEmployeeId: "",
    amount: "",
  });
  const [beforeDate, setBeforeDate] = useState("");
  const [afterDate, setAfterDate] = useState("");

  const fetchPayouts = async (filters = {}) => {
    setLoadError("");
    try {
      const params = new URLSearchParams();
      if (filters.beforeDate)
        params.append(
          "beforeDate",
          formatDateToISO(filters.beforeDate, "23:59:59.999")
        );
      if (filters.afterDate)
        params.append("afterDate", formatDateToISO(filters.afterDate, "00:00"));
      const data = await getJson(`/payouts/search?${params.toString()}`);
      setfetchedPayouts(Array.isArray(data) ? data : []);
    } catch (error) {
      setfetchedPayouts([]);
      setLoadError(`Payouts not loaded: ${error.message}`);
    }
  };

  const handleSearch = () => fetchPayouts({ beforeDate, afterDate });

  useEffect(() => {
    fetchPayouts();
  }, []);

  const handleCreatePayout = async () => {
    // The monthly report takes payouts off the profit, so a negative one would
    // raise it. The server does not check this.
    if (payout.amount !== "" && payout.amount <= 0) {
      await showDialog({
        type: "error",
        title: "Payout Not Saved",
        message: "The amount must be more than 0.",
      });
      return;
    }
    if (!payout.collectedEmployeeId || !payout.amount || !payout.description) {
      await showDialog({
        type: "error",
        title: "Missing Fields",
        message: "Please fill all fields before submitting.",
      });
      return;
    }

    try {
      await postJson("/payouts/create", payout);
    } catch (error) {
      await showDialog({
        type: "error",
        title: "Payout Not Saved",
        message:
          error.status === 0
            ? `${error.message}\nCheck the payout list first, because the server may have saved it.`
            : error.message,
      });
      return;
    }
    await showDialog({
      type: "info",
      message: "Payout created successfully!",
    });
    setPayout({ description: "", collectedEmployeeId: "", amount: "" });
    fetchPayouts();
  };

  return (
    <div style={{ backgroundColor: "#eff5fd", padding: "20px" }}>
      <h2 style={{ color: "rgb(0, 51, 102)", marginBottom: "10px" }}>
        Payouts
      </h2>
      <div className="employee-layout">
        <div className="table-section">
          <div className="emfilter-section">
            <input
              type="date"
              value={afterDate}
              onChange={(e) => setAfterDate(e.target.value)}
              className="filter-input"
            />
            <input
              type="date"
              value={beforeDate}
              onChange={(e) => setBeforeDate(e.target.value)}
              className="filter-input"
            />
            <button
              className="search-btn1"
              onClick={handleSearch}
            >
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
              className="employee-table1"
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
                <tr style={{ backgroundColor: "#e6f2ff" }}>
                  <th>Date & Time</th>
                  <th>Amount</th>
                  <th>Description</th>
                  <th>Collected Emp</th>
                  <th>Logged Emp</th>
                </tr>
              </thead>
              <tbody>
                {loadError && (
                  <tr>
                    <td colSpan="5" style={{ textAlign: "center" }}>
                      <LoadError message={loadError} onRetry={handleSearch} />
                    </td>
                  </tr>
                )}
                {fetchedPayouts.map((payout, index) => (
                  <tr key={index}>
                    <td>{formatDateToLocalString(new Date(payout.date))}</td>
                    <td>{payout.amount}</td>
                    <td>{payout.description}</td>
                    <td>{payout.collectedEmployee?.firstName || "-"}</td>
                    <td>{payout.loggedInEmployee?.firstName || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="form-section">
          <input
            type="text"
            placeholder="Description"
            className="inout-input"
            value={payout.description}
            onChange={(e) =>
              setPayout({ ...payout, description: e.target.value })
            }
          />
          <input
            type="number"
            placeholder="Amount"
            className="inout-input"
            value={payout.amount}
            onChange={(e) =>
              setPayout({ ...payout, amount: parseFloat(e.target.value) })
            }
            min="0"
          />
          <select
            className="inout-input"
            value={payout.collectedEmployeeId}
            onChange={(e) =>
              setPayout({ ...payout, collectedEmployeeId: e.target.value })
            }
            style={{ paddingRight: "5px" }}
          >
            <option value="" disabled>
              Select an Employee
            </option>
            {employee.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.firstName}
              </option>
            ))}
          </select>
          {employeesError && (
            <LoadError message={employeesError} onRetry={loadEmployees} />
          )}
          <button onClick={handleCreatePayout} className="search-btn">
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export default Payout;
