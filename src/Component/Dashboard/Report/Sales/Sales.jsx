import React, { useState, useEffect } from "react";
import "./Sales.css";
import { formatDateToISO, formatDateToLocalString } from "../../../../utils";
import { getJson } from "../../../../posApi";
import { useUrlFilters } from "../../../../paymentHelpers";
import LoadError from "../../LoadError/LoadError";
import BillLink from "../BillLink/BillLink";

const NO_FILTERS = { startDate: "", endDate: "", barcode: "" };

function Sales() {
  const [branch, setBranch] = useState("All");
  // Kept in the address, so Back from a bill shows the same list
  const [{ startDate, endDate, barcode }, setFilter] = useUrlFilters(NO_FILTERS);
  const [data, setData] = useState([]);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    handleSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- later only by Search
  }, []);

  const fetchSalesData = async (filters = {}) => {
    setLoadError("");
    try {
      const queryParams = new URLSearchParams();

      if (filters.barCode) queryParams.append("barCode", filters.barCode);
      if (filters.finalizedAfter)
        queryParams.append("finalizedAfter", formatDateToISO(filters.finalizedAfter, "00:00"));
      if (filters.finalizedBefore)
        queryParams.append("finalizedBefore", formatDateToISO(filters.finalizedBefore, "23:59:59.999"));

      const result = await getJson(`/items/search?${queryParams.toString()}`);
      const updated = (Array.isArray(result) ? result : []).map((item) => ({
        ...item,
        profit: item.salesPrice - item.price,
      }));
      setData(updated);
    } catch (error) {
      setData([]);
      setLoadError(`Sales not loaded: ${error.message}`);
    }
  };

  const handleSearch = () => {
    const filters = {
      barCode: barcode.trim(),
      finalizedAfter: startDate || undefined,
      finalizedBefore: endDate || undefined,
    };
    fetchSalesData(filters);
  };

  const totalPrice = (data?.reduce((sum, item) => sum + ((parseFloat(item?.inventory?.buyPrice)*item?.quantity) || 0), 0)).toFixed(2);
  const totalSalePrice = (data.reduce(
    (sum, item) => sum + ((parseFloat(item.unitPrice) || 0) * (item?.quantity || 0)) ,
    0
  )).toFixed(2);
  const totalProfit = (data.reduce(
    (sum, item) => sum + (((parseFloat(item.unitPrice) || 0) - (parseFloat(item?.inventory?.buyPrice) || 0)) * (item?.quantity || 0)) ,
    0
  )).toFixed(2);

  const handlePrint = () => {
  window.print();
};


  return (
    <div>
    <div className="sales-report-container">
      <h2 style={{ color: "rgb(0, 51, 102)",marginBottom:"10px" }}>Sales Item History</h2>
      <div className="sales-filter-section">
        <input
          type="text"
          placeholder="Search by Barcode..."
          className="searchbar"
          value={barcode}
          onChange={(e) => setFilter("barcode", e.target.value)}
        />
        <input
          type="date"
          value={startDate}
          onChange={(e) => setFilter("startDate", e.target.value)}
          className="date-picker"
        />
        <input
          type="date"
          value={endDate}
          onChange={(e) => setFilter("endDate", e.target.value)}
          className="date-picker"
        />
        <button
          className="searchbutton"
          style={{
            padding: "10px",
            backgroundColor: "#4682b4",
            color: "white",
          }}
          onClick={handleSearch}
        >
          Search
        </button>
      </div>

      <div style={{ display: "flex", gap: "15px", flexDirection:"row" }}>
        <div
          style={{
            marginTop: "20px",
            borderRadius: "10px",
            border: "1px solid #d0e1f9",
            backgroundColor: "#f4faff",
            boxShadow: "0px 4px 8px rgba(0, 123, 255, 0.1)",
            padding: "0",
            flex: 4.5,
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
            <thead
              style={{
                backgroundColor: "#cce5ff",
                textAlign: "left",
              }}
            >
              <tr>
                <th>#</th>
                <th>Ref</th>
                <th>Bill</th>
                <th>Barcode</th>
                <th>Product Name</th>
                <th>Buy Price</th>
                <th>Unit Price</th>
                <th>Qnty</th>
                <th>Subtotal</th>
                <th>Profit</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {loadError && (
                <tr>
                  <td colSpan="11" style={{ textAlign: "center" }}>
                    <LoadError message={loadError} onRetry={handleSearch} />
                  </td>
                </tr>
              )}
              {data.map((item, index) => (
                <tr key={item.id || index}>
                  <td>{index + 1}</td>
                  <td>{item.id}</td>
                  <td>
                    <BillLink billId={item.bill?.id} />
                  </td>
                  <td>{item.inventory?.product?.barCode || "N/A"}</td>
                  <td style={{fontSize:10}}>{item.inventory?.product?.name || "N/A"}</td>
                  <td>{item.inventory.buyPrice}</td>
                  <td>{item.unitPrice}</td>
                  <td>{item.quantity}</td>
                  <td>{(item.unitPrice * item.quantity).toFixed(2)}</td>
                  <td>
                    {((item.unitPrice - item.inventory.buyPrice)*item.quantity).toFixed(2)}
                  </td>
                  
                  <td style={{fontSize:10}}>
                    {item.bill.finalized
                      ? formatDateToLocalString(new Date(item.bill.finalized))
                      : "N/A"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div
          className="summary"
          style={{
            flex: 1,
            borderRadius: "10px",
            border: "1px solid #d0e1f9",
            backgroundColor: "#f4faff",
            boxShadow: "0px 4px 8px rgba(0, 123, 255, 0.1)",
            padding: "15px",
            maxHeight: "400px"
          }}
        >
          <p style={{ marginTop: "15px",fontSize: "15px" }}>Total Buy Price:</p>
          <p style={{ fontSize: "14px", color: "#0077cc" }}>Rs.{totalPrice}</p>
          <p style={{ marginTop: "15px",fontSize: "15px"  }}>Total Sale Price:</p>
          <p style={{ fontSize: "14px", color: "#0077cc" }}>Rs.{totalSalePrice}</p>
          <p style={{ marginTop: "15px",fontSize: "15px"  }}>Total Profit:</p>
          <p style={{ fontSize: "14px", color: "#0077cc" }}>Rs.{totalProfit}</p>
          <button className="searchbutton" style={{float:"right",padding:"10px 25px 10px 25px"}} onClick={handlePrint}>Print</button>
        </div>
      </div>
    </div>
    </div>
  );
}

export default Sales;
