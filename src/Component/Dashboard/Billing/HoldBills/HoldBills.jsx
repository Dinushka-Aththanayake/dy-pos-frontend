import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { showDialog } from "../../../../dialogs";
import { getJson } from "../../../../posApi";
import LoadError from "../../LoadError/LoadError";

// Billing locks the customer and vehicle of a job card, so they must be the ones
// on the job card now. It can be edited after the bill was held.
const readJobCardDetails = async (bill) => {
  const created = encodeURIComponent(bill.jobCard.created);
  const found = await getJson(
    `/jobCards/search?createdAfter=${created}&createdBefore=${created}`
  );
  const jobCard = found.find((item) => item.id === bill.jobCard.id);
  if (!jobCard) throw new Error(`Job card ${bill.jobCard.id} was not found.`);

  const samePhone = jobCard.customerTelephone === bill.customerTelephone;
  return {
    ...bill,
    customerName: jobCard.customerName,
    customerTelephone: jobCard.customerTelephone,
    customerNumPlate: jobCard.numPlate,
    // Another phone is another customer, with another credit period
    customer: samePhone ? bill.customer : null,
    dueDate: samePhone ? bill.dueDate : null,
  };
};

function HoldBills() {
  const [bills, setBills] = useState([]);
  const navigate = useNavigate();
  const [loadError, setLoadError] = useState("");

  const fetchHeldBills = async () => {
    setLoadError("");
    try {
      const data = await getJson("/bills/search?isFinalized=");
      setBills(Array.isArray(data) ? data : []);
    } catch (error) {
      setLoadError(`Held bills not loaded: ${error.message}`);
    }
  };

  useEffect(() => {
    fetchHeldBills();
  }, []);

  const openBill = async (bill) => {
    try {
      const holdbill = bill.jobCard ? await readJobCardDetails(bill) : bill;
      navigate("/billing", { state: { holdbill } });
    } catch (error) {
      await showDialog({
        type: "error",
        title: "Bill Not Opened",
        message: `The bill was not opened. ${error.message}`,
      });
    }
  };

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleString("en-GB", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Colombo",
    });
  };

  return (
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
            <th>Number Plate</th>
            <th>Customer Name</th>
            <th>Mobile Number</th>
            <th>Created Date</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {bills.length === 0 ? (
            <tr>
              <td colSpan="6" style={{ textAlign: "center", padding: "10px" }}>
                {loadError ? (
                  <LoadError message={loadError} onRetry={fetchHeldBills} />
                ) : (
                  "No held bills found."
                )}
              </td>
            </tr>
          ) : (
            bills.map((bill, index) => (
              <tr key={bill.id}>
                <td>{index + 1}</td>
                <td>{bill.customerNumPlate || "N/A"}</td>
                <td>{bill.customerName || "N/A"}</td>
                <td>{bill.customerTelephone || "N/A"}</td>
                <td>{formatDate(bill.created)}</td>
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
                    onClick={() => openBill(bill)}
                  >
                    Unhold
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export default HoldBills;
