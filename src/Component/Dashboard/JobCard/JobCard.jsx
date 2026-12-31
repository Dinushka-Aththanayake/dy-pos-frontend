import "./JobCard.css";
import { useNavigate } from "react-router-dom";
import { useState, useEffect, useMemo } from "react";
import { div, s } from "framer-motion/client";
import { formatClockTime, formatDateToISO } from "../../../utils";
import { toSriLankaDay } from "../../../billHelpers";
import { getJson } from "../../../posApi";
import LoadError from "../LoadError/LoadError";

// Utility for showing dialogs
const showDialog = async (options) => {
  if (window.electronAPI && window.electronAPI.showMessageBox) {
    await window.electronAPI.showMessageBox(options);
  } else {
    window.alert(options.message || options.title || "");
  }
};

function JobCard() {
  const Navigate = useNavigate();
  const [jobCards, setJobCards] = useState([]);
  const [selectedJobCard, setSelectedJobCard] = useState(null);
  const [loadError, setLoadError] = useState("");

  const [loading, setLoading] = useState(true);

  const [searchName, setSearchName] = useState("");
  const [searchNumPlate, setSearchNumPlate] = useState("");
  const [createdAfter, setCreatedAfter] = useState("");
  const [createdBefore, setCreatedBefore] = useState("");

  const formatDate = (datetime) => {
    if (!datetime) return { date: "", time: "" };
    return {
      date: toSriLankaDay(datetime),
      time: formatClockTime(datetime, {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
  };

  // The server only finds a full name, so parts of a name are matched here. It
  // sends every job card of the other filters, so none is missed.
  const fetchJobCards = async (params = {}, name = "") => {
    const words = name.toLowerCase().split(/\s+/).filter(Boolean);
    setLoadError("");
    setLoading(true);
    try {
      const data = await getJson(
        `/jobCards/search?${new URLSearchParams(params).toString()}`
      );
      setJobCards(
        (Array.isArray(data) ? data : []).filter((card) => {
          const customerName = (card.customerName || "").toLowerCase();
          return words.every((word) => customerName.includes(word));
        })
      );
    } catch (error) {
      setJobCards([]);
      setLoadError(`Job cards not loaded: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchJobCards(); // Initial load
  }, []);

  const handleSearch = () => {
    // The card picked before may not be in the new list
    setSelectedJobCard(null);
    const params = {};
    if (searchNumPlate) params.numPlate = searchNumPlate;
    try {
      if (createdAfter)
        params.createdAfter = formatDateToISO(createdAfter, "00:00");
      if (createdBefore)
        params.createdBefore = formatDateToISO(createdBefore, "23:59:59.999");
    } catch (error) {
      setJobCards([]);
      setLoadError(error.message);
      return;
    }
    fetchJobCards(params, searchName);
  };

  // Until the user clicks a row, show the most recently created job card.
  const latestJobCard = useMemo(
    () =>
      jobCards.reduce(
        (latest, card) =>
          !latest || new Date(card.created) > new Date(latest.created)
            ? card
            : latest,
        null
      ),
    [jobCards]
  );
  const activeJobCard = selectedJobCard || latestJobCard;

  return (
    <div className="jobcard">
      <div className="jc-header">
        <h2 className="jc-title">
          Job Cards
        </h2>
        <button
          type="button"
          className="jc-btn jc-btn--primary"
          onClick={() => Navigate("new")}
        >
          Create Job Card
        </button>
      </div>

      <div className={`jc-content${activeJobCard ? " has-selection" : ""}`}>
        <section className="jc-panel jc-list" aria-label="Job card list">
            <div className="jc-filters">
              <input
                type="text"
                className="jc-input jc-input--text"
                aria-label="Search by Customer Name"
                placeholder="Search by Customer Name..."
                value={searchName}
                onChange={(e) => setSearchName(e.target.value)}
              />
              <input
                type="text"
                className="jc-input jc-input--text"
                aria-label="Search by Number Plate"
                placeholder="Search by Number Plate..."
                value={searchNumPlate}
                onChange={(e) =>
                  setSearchNumPlate(e.target.value.toUpperCase())
                }
              />
              <input
                type="date"
                className="jc-input jc-input--date"
                aria-label="Created after"
                value={createdAfter}
                onChange={(e) => setCreatedAfter(e.target.value)}
              />
              <input
                type="date"
                className="jc-input jc-input--date"
                aria-label="Created before"
                value={createdBefore}
                onChange={(e) => setCreatedBefore(e.target.value)}
              />
              <button
                type="button"
                className="jc-btn jc-btn--primary"
                onClick={handleSearch}
              >
                Search
              </button>
            </div>
          <div className="jc-table-scroll">
            <table className="jc-table">
              <thead>
                <tr>
                  <th scope="col" className="is-num is-index">#</th>
                  <th scope="col">Customer</th>
                  <th scope="col" className="is-num">Created</th>
                  <th scope="col" className="is-num">Completed</th>
                  <th scope="col" className="is-status">Status</th>
                </tr>
              </thead>
              <tbody>
                {loadError && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: "center" }}>
                      <LoadError message={loadError} onRetry={handleSearch} />
                    </td>
                  </tr>
                )}
                {!loadError && !loading && jobCards.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: "center" }}>
                      No job cards found.
                    </td>
                  </tr>
                )}
                {jobCards.map((jobCard, index) => (
                  <tr
                    key={index}
                    tabIndex={0}
                    aria-current={
                      activeJobCard?.id === jobCard.id ? "true" : undefined
                    }
                    onClick={() => setSelectedJobCard(jobCard)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedJobCard(jobCard);
                      }
                    }}
                    className={`jc-row${
                      activeJobCard === jobCard ? " selected-row" : ""
                    }${activeJobCard?.id === jobCard.id ? " is-selected" : ""}`}
                  >
                    <td className="is-num is-index">{index + 1}</td>
                    <td className="is-customer" title={jobCard.customerName}>
                      {jobCard.customerName || "-"}
                    </td>
                    <td className="is-num">{formatDate(jobCard.created).date}</td>
                    <td className="is-num">{formatDate(jobCard.completed).date}</td>
                    <td className="is-status">
                      <span
                        className={`jc-status ${jobCard.status.toLowerCase()}`}
                      >
                        {jobCard.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Right Section - Job Details */}
        {activeJobCard && (
          <section className="jc-panel jc-details" aria-label="Job card details">
            <div className="jc-info">
              <div className="jc-info-head">
                <div className="jc-field">
                  <span className="jc-label">Number Plate:</span>
                  <span className="jc-plate">
                    {activeJobCard ? activeJobCard.numPlate : ""}
                  </span>
                </div>
                <span
                  className={`jc-status ${String(
                    activeJobCard.status || ""
                  ).toLowerCase()}`}
                >
                  {activeJobCard.status}
                </span>
              </div>
              <dl className="jc-info-grid">
                <div className="jc-field">
                  <dt className="jc-label">Reference Number:</dt>
                  <dd className="jc-value">
                    {activeJobCard ? activeJobCard.id : ""}
                  </dd>
                </div>
                <div className="jc-field">
                  <dt className="jc-label">Name:</dt>
                  <dd className="jc-value">
                    {activeJobCard ? activeJobCard.customerName : ""}
                  </dd>
                </div>
                <div className="jc-field">
                  <dt className="jc-label">Mobile Number:</dt>
                  <dd className="jc-value">
                    {activeJobCard ? activeJobCard.customerTelephone : ""}
                  </dd>
                </div>
                <div className="jc-field">
                  <dt className="jc-label">Start Date:</dt>
                  <dd className="jc-value">
                    {activeJobCard
                      ? formatDate(activeJobCard.created).date
                      : ""}
                  </dd>
                </div>
                <div className="jc-field">
                  <dt className="jc-label">End Date:</dt>
                  <dd className="jc-value">
                    {activeJobCard
                      ? formatDate(activeJobCard.completed).date
                      : ""}
                  </dd>
                </div>
                <div className="jc-field">
                  <dt className="jc-label">Branch:</dt>
                  <dd className="jc-value">
                    {activeJobCard?.branch?.name || ""}
                  </dd>
                </div>
              </dl>
            </div>
            <div className="jc-table-scroll">
              <table className="jc-table">
                <thead>
                  <tr>
                    <th scope="col" className="is-num is-index">#</th>
                    <th scope="col">Job</th>
                    <th scope="col" className="is-num">Start Time</th>
                    <th scope="col" className="is-num">End Time</th>
                    <th scope="col" className="is-num">Charge</th>
                    <th scope="col">Employee</th>
                  </tr>
                </thead>
                <tbody>
                  {activeJobCard?.jobs?.map((job, index) => {
                    return (
                      <tr key={job.id}>
                        <td className="is-num is-index">{index + 1}</td>
                        <td className="is-strong">{job.title}</td>
                        <td className="is-num">{formatDate(job.startTime).time}</td>
                        <td className="is-num">{formatDate(job.endTime).time}</td>
                        <td className="is-num is-charge">{job.charge}</td>
                        <td>{job.employee.firstName}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!(activeJobCard.status === "COMPLETED") && (
              <div className="jc-actions">
                <button
                  type="button"
                  className="jc-btn jc-btn--primary"
                  disabled={
                    !activeJobCard || activeJobCard.status === "COMPLETED"
                  }
                  onClick={async () => {
                    if (!activeJobCard) {
                      await showDialog({
                        type: "error",
                        title: "No Selection",
                        message: "Please select a Job Card first.",
                      });
                    } else if (activeJobCard.status === "COMPLETED") {
                      await showDialog({
                        type: "error",
                        title: "Cannot Edit",
                        message:
                          "Completed bill cannot be edited or billed again.",
                      });
                    } else {
                      Navigate("/billing", {
                        state: { jobCard: activeJobCard },
                      });
                    }
                  }}
                >
                  Create a Bill
                </button>

                <button
                  type="button"
                  className="jc-btn jc-btn--secondary"
                  disabled={
                    !activeJobCard || activeJobCard.status === "COMPLETED"
                  }
                  onClick={async () => {
                    if (!activeJobCard) {
                      await showDialog({
                        type: "error",
                        title: "No Selection",
                        message: "Please select a Job Card first.",
                      });
                    } else if (activeJobCard.status === "COMPLETED") {
                      await showDialog({
                        type: "error",
                        title: "Cannot Edit",
                        message:
                          "Completed bill cannot be edited or billed again.",
                      });
                    } else {
                      Navigate("new", { state: { jobcard: activeJobCard } });
                    }
                  }}
                >
                  Edit
                </button>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

export default JobCard;
