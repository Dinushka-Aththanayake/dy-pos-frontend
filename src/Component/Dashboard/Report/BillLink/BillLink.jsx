/* eslint-disable react/prop-types -- this project does not use the prop-types library */
import { useNavigate } from "react-router-dom";
import "./BillLink.css";

// A bill number that opens the bill. "-" when there is no bill yet.
function BillLink({ billId }) {
  const navigate = useNavigate();
  if (!billId) return "-";
  return (
    <button
      type="button"
      className="bill-link"
      aria-label={`Open bill ${billId}`}
      onClick={() =>
        navigate("/history/show", { state: { billid: billId, showBack: true } })
      }
    >
      {billId}
    </button>
  );
}

export default BillLink;
