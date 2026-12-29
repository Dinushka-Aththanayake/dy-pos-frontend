import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import "./Customers.css";
import CustomerForm from "./CustomerForm/CustomerForm";
import { showConfirm, showDialog } from "../../../dialogs";
import { formatMoney, getJson, isAdmin, postJson } from "../../../posApi";

const SEARCH_DELAY_MS = 300;

function Customers() {
  const navigate = useNavigate();
  const location = useLocation();
  const admin = isAdmin();
  // The details page sends the filters back, so the list looks the same on return
  const savedFilters = location.state?.filters;

  const [searchText, setSearchText] = useState(savedFilters?.search ?? "");
  const [search, setSearch] = useState((savedFilters?.search ?? "").trim());
  const [type, setType] = useState(savedFilters?.type ?? "");
  const [status, setStatus] = useState(savedFilters?.status ?? "true");

  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState(null);
  // null = form closed, {} = new customer, otherwise the customer being edited
  const [formCustomer, setFormCustomer] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (search) params.append("search", search);
    if (type) params.append("type", type);
    if (status) params.append("isActive", status);

    setLoading(true);
    setError("");
    getJson(`/customers/search?${params.toString()}`, { signal: controller.signal })
      .then((data) => {
        // Newest customer first; the server sorts by name
        const list = Array.isArray(data) ? data : [];
        setCustomers(
          [...list].sort(
            (a, b) => new Date(b.created) - new Date(a.created) || b.id - a.id
          )
        );
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err.message);
        setLoading(false);
      });

    return () => controller.abort();
  }, [search, type, status, reloadKey]);

  const reload = () => setReloadKey((key) => key + 1);

  const handleSaved = (saved) => {
    setNotice(`${saved.name} was saved.`);
    setFormCustomer(null);
    reload();
  };

  const handleToggleActive = async (customer) => {
    const action = customer.isActive ? "Deactivate" : "Reactivate";
    const debtNote =
      customer.isActive && customer.outstandingDebt > 0
        ? `\nThis customer still owes ${formatMoney(customer.outstandingDebt)}.`
        : "";
    setNotice("");
    setBusyId(customer.id);
    try {
      const confirmed = await showConfirm({
        title: `${action} customer`,
        message: `${action} ${customer.name}?${debtNote}`,
      });
      if (!confirmed) return;
      await postJson("/customers/update", {
        id: customer.id,
        isActive: !customer.isActive,
      });
      setNotice(
        `${customer.name} was ${customer.isActive ? "deactivated" : "reactivated"}.`
      );
      reload();
    } catch (err) {
      await showDialog({
        type: "error",
        title: `${action} Failed`,
        message: err.message,
      });
    } finally {
      setBusyId(null);
    }
  };

  const hasFilters = Boolean(search || type || status);

  return (
    <div className="customers">
      <div className="customers-header">
        <h2 className="customers-title">Customers</h2>
        <button
          type="button"
          className="customers-btn customers-btn--primary"
          onClick={() => {
            setNotice("");
            setFormCustomer({});
          }}
        >
          Add Customer
        </button>
      </div>

      <div className="customers-filters">
        <input
          type="text"
          className="customers-input customers-search"
          aria-label="Search customers"
          placeholder="Search by Name, Telephone or Vehicle Number..."
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
        />
        <select
          className="customers-input"
          aria-label="Customer type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All types</option>
          <option value="RETAIL">Retail</option>
          <option value="WHOLESALE">Wholesale</option>
        </select>
        <select
          className="customers-input"
          aria-label="Customer status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="true">Active</option>
          <option value="false">Inactive</option>
          <option value="">Active and inactive</option>
        </select>
      </div>

      <p className="customers-notice" role="status">
        {notice}
      </p>

      {error ? (
        <div className="customers-message customers-message--error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="customers-btn customers-btn--secondary"
            onClick={reload}
          >
            Try again
          </button>
        </div>
      ) : loading && customers.length === 0 ? (
        <div className="customers-message">Loading customers...</div>
      ) : customers.length === 0 ? (
        <div className="customers-message">
          {hasFilters ? "No customers match this search." : "No customers yet."}
        </div>
      ) : (
        <div className="customers-table-scroll" aria-busy={loading}>
          <table className="customers-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Telephone</th>
                <th>Vehicle No</th>
                <th>Type</th>
                <th className="is-num">Debt</th>
                <th className="is-num">Overdue</th>
                <th className="is-num">Savings</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((customer) => (
                <tr key={customer.id}>
                  <td className="is-name">{customer.name}</td>
                  <td>{customer.telephone}</td>
                  <td className="is-nowrap">{customer.numPlate || "-"}</td>
                  <td>{customer.type === "WHOLESALE" ? "Wholesale" : "Retail"}</td>
                  <td className="is-num">{formatMoney(customer.outstandingDebt)}</td>
                  <td
                    className={
                      customer.overdueDebt > 0 ? "is-num is-overdue" : "is-num"
                    }
                  >
                    {formatMoney(customer.overdueDebt)}
                  </td>
                  <td className="is-num">{formatMoney(customer.creditBalance)}</td>
                  <td>{customer.isActive ? "Active" : "Inactive"}</td>
                  <td>
                    <div className="customers-row-actions">
                      <button
                        type="button"
                        className="customers-btn customers-btn--secondary customers-btn--sm"
                        aria-label={`View ${customer.name}`}
                        onClick={() =>
                          navigate(`/customers/${customer.id}`, {
                            state: { filters: { search: searchText, type, status } },
                          })
                        }
                      >
                        View
                      </button>
                      <button
                        type="button"
                        className="customers-btn customers-btn--secondary customers-btn--sm"
                        aria-label={`Edit ${customer.name}`}
                        disabled={busyId === customer.id}
                        onClick={() => {
                          setNotice("");
                          setFormCustomer(customer);
                        }}
                      >
                        Edit
                      </button>
                      {admin && (
                        <button
                          type="button"
                          className={`customers-btn customers-btn--sm ${
                            customer.isActive
                              ? "customers-btn--danger"
                              : "customers-btn--secondary"
                          }`}
                          aria-label={`${
                            customer.isActive ? "Deactivate" : "Reactivate"
                          } ${customer.name}`}
                          disabled={busyId !== null}
                          onClick={() => handleToggleActive(customer)}
                        >
                          {customer.isActive ? "Deactivate" : "Reactivate"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {formCustomer && (
        <CustomerForm
          customer={formCustomer.id ? formCustomer : null}
          onClose={() => setFormCustomer(null)}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}

export default Customers;
