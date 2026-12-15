import React, { useState, useEffect, useMemo } from "react";
import "./Appoinment.css";
import { useNavigate } from "react-router-dom";
import { formatDateToISO } from "../../../utils";
import { CheckBox } from "@mui/icons-material";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

// Utility for showing dialogs
const showDialog = async (options) => {
  if (window.electronAPI && window.electronAPI.showMessageBox) {
    return await window.electronAPI.showMessageBox(options);
  } else {
    return window.alert(options.message || options.title || "");
  }
};

// Utility for showing confirmation dialogs
const showConfirm = async (options) => {
  if (window.electronAPI && window.electronAPI.showMessageBox) {
    const result = await window.electronAPI.showMessageBox({
      type: options.type || "question",
      buttons: options.buttons || ["Yes", "No"],
      title: options.title || "Confirm",
      message: options.message || "",
      defaultId: 0,
      cancelId: 1,
    });
    return result.response === 0;
  } else {
    return window.confirm(options.message || options.title || "Are you sure?");
  }
};

function Appointment() {
  const Navigate = useNavigate();
  const [branches, setBranches] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [filteredAppointments, setFilteredAppointments] = useState([]);
  const [searchPlate, setSearchPlate] = useState("");
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedBranch, setSelectedBranch] = useState("All");
  const [isPending, setIsPending] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("access_token");

    fetch(`${API_BASE_URL}/branches/findAll`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
    })
      .then((response) => response.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setBranches(data);
        } else {
          console.error("Unexpected response format:", data);
          setBranches([]);
        }
      })
      .catch((error) => console.error("Error fetching branches!", error));
  }, []);

  const fetchAppointments = async () => {
    const token = localStorage.getItem("access_token");

    try {
      const response = await fetch(`${API_BASE_URL}/appointments/search`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (Array.isArray(data)) {
        setAppointments(data);
        setFilteredAppointments(data);
      } else {
        console.error("Unexpected response format:", data);
        setAppointments([]);
        setFilteredAppointments([]);
      }
    } catch (error) {
      console.error("Error fetching appointments!", error);
    }
  };

  useEffect(() => {
    fetchAppointments();
  }, []);

  const handleSearch = (pendingOnly = isPending) => {
    // New results: drop the user's pick so the panel falls back to the top row
    setSelectedAppointment(null);
    const token = localStorage.getItem("access_token");
    const url = new URL(`${API_BASE_URL}/appointments/search`);

    if (searchPlate.trim() !== "") {
      url.searchParams.append("numPlate", searchPlate.trim().toUpperCase());
    }

    if (selectedDate) {
      url.searchParams.append(
        "afterDate",
        formatDateToISO(selectedDate, "00:00")
      );
      url.searchParams.append(
        "beforeDate",
        formatDateToISO(selectedDate, "23:59")
      );
    }

    if (pendingOnly) {
      url.searchParams.append("status", "PENDING");
    }

    if (selectedBranch !== "All") {
      const branchObj = branches.find((b) => b.name === selectedBranch);
      if (branchObj) {
        url.searchParams.append("branchId", branchObj.id);
      }
    }

    fetch(url.toString(), {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
    })
      .then((response) => response.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setFilteredAppointments(data);
        } else {
          console.error("Unexpected search response format:", data);
          setFilteredAppointments([]);
        }
      })
      .catch((error) => {
        console.error("Error searching appointments!", error);
        setFilteredAppointments([]);
      });
  };

  const handleDateChange = (e) => {
    setSelectedDate(e.target.value);
  };

  const handleBranchChange = (e) => {
    setSelectedBranch(e.target.value);
  };

  const handleCancel = async (id) => {
    if (!id) return;

    const appointmentId = Number(id);

    const confirmed = await showConfirm({
      type: "warning",
      title: "Cancel Appointment",
      message: "Are you sure you want to cancel this appointment?",
    });
    if (!confirmed) return;

    const token = localStorage.getItem("access_token");
    try {
      const response = await fetch(`${API_BASE_URL}/appointments/cancel`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: appointmentId }),
      });

      if (response.ok) {
        await showDialog({
          type: "info",
          message: "Appointment canceled successfully.",
        });
        // Refresh with the current filters so the pending-only view stays applied
        handleSearch();
        setSelectedAppointment(null);
      } else {
        const errorData = await response.json();
        await showDialog({
          type: "error",
          title: "Cancel Failed",
          message: `Failed to cancel the appointment: ${errorData.message}`,
        });
      }
    } catch (error) {
      console.error("Error canceling appointment:", error);
      await showDialog({
        type: "error",
        title: "Error",
        message: "An error occurred while canceling the appointment.",
      });
    }
  };

  const handleAppointmentClick = (appointment) => {
    setSelectedAppointment(appointment);
  };

  // Latest appointment (by date/time) at the top of the table
  const sortedAppointments = useMemo(
    () =>
      [...filteredAppointments].sort(
        (a, b) => new Date(b.datetime) - new Date(a.datetime)
      ),
    [filteredAppointments]
  );

  // Until the user clicks a row, show the latest appointment (top row).
  const displayedAppointment = selectedAppointment ?? sortedAppointments[0] ?? null;

  const formatDate = (datetime) => {
    const dateObj = new Date(datetime);
    const date = dateObj.toLocaleDateString();
    const time = dateObj.toLocaleTimeString();
    return { date, time };
  };

  const isClosed = (appointment) =>
    !appointment ||
    appointment.status === "CANCELLED" ||
    appointment.status === "COMPLETED";

  const handleCancelClick = async () => {
    if (isClosed(displayedAppointment)) {
      await showDialog({
        type: "warning",
        message: "Action not allowed for CANCELLED or COMPLETED appointments.",
      });
      return;
    }
    await handleCancel(displayedAppointment.id);
  };

  const handleCreateJobcard = async () => {
    if (isClosed(displayedAppointment)) {
      await showDialog({
        type: "warning",
        message:
          "You cannot create a jobcard for a CANCELLED or COMPLETED appointment.",
      });
      return;
    }

    const token = localStorage.getItem("access_token");

    try {
      const response = await fetch(`${API_BASE_URL}/appointments/complete`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id: displayedAppointment.id }),
      });

      if (response.ok) {
        Navigate("/jobcard/new", {
          state: { appointments: displayedAppointment },
        });
      } else {
        const errorData = await response.json();
        await showDialog({
          type: "error",
          title: "Error",
          message: errorData.message || "Failed to complete appointment.",
        });
      }
    } catch (error) {
      console.error("Error completing appointment:", error);
      await showDialog({
        type: "error",
        title: "Error",
        message: error.message || "Failed to complete appointment.",
      });
    }
  };

  const handleEdit = async () => {
    if (isClosed(displayedAppointment)) {
      await showDialog({
        type: "warning",
        message: "You cannot edit a CANCELLED or COMPLETED appointment.",
      });
      return;
    }
    Navigate("new", { state: { appointmentsss: displayedAppointment } });
  };

  const statusClass = (status) => String(status || "").toLowerCase();

  return (
    <div className="appointment">
      <div className="ap-header">
        <h2 className="ap-title">Appointments</h2>
        <button
          type="button"
          className="ap-btn ap-btn--primary"
          onClick={() => Navigate("new")}
        >
          Create Appointment
        </button>
      </div>

      <div className={`ap-content${displayedAppointment ? " has-selection" : ""}`}>
        <section className="ap-panel ap-list" aria-label="Appointment list">
          <div className="ap-filters">
            <input
              type="text"
              className="ap-input ap-input--plate"
              aria-label="Search by Number Plate"
              placeholder="Search by Number Plate..."
              value={searchPlate}
              onChange={(e) => setSearchPlate(e.target.value.toUpperCase())}
            />
            <input
              type="date"
              className="ap-input ap-input--date"
              aria-label="Appointment date"
              value={selectedDate}
              onChange={handleDateChange}
            />
            <label className="ap-check">
              <input
                type="checkbox"
                checked={isPending}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIsPending(checked);
                  handleSearch(checked); // pass the new value; state isn't updated yet
                }}
              />
              Show pending only
            </label>
            <button
              type="button"
              className="ap-btn ap-btn--primary"
              onClick={() => handleSearch()}
            >
              Search
            </button>
          </div>

          <div className="ap-table-scroll">
            <table className="ap-table">
              <thead>
                <tr>
                  <th scope="col" className="is-num is-index">#</th>
                  <th scope="col">Vehicle Number</th>
                  <th scope="col" className="is-num">Date</th>
                  <th scope="col">Branch</th>
                  <th scope="col" className="is-status">Status</th>
                </tr>
              </thead>
              <tbody>
                {sortedAppointments.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="ap-empty">
                      No appointments found.
                    </td>
                  </tr>
                ) : (
                  sortedAppointments.map((appointment, index) => {
                    const isActive = displayedAppointment?.id === appointment.id;
                    return (
                      <tr
                        key={appointment.id}
                        tabIndex={0}
                        aria-current={isActive ? "true" : undefined}
                        onClick={() => handleAppointmentClick(appointment)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleAppointmentClick(appointment);
                          }
                        }}
                        className={`ap-row${isActive ? " is-selected" : ""}`}
                      >
                        <td className="is-num is-index">{index + 1}</td>
                        <td className="is-plate">{appointment.numPlate}</td>
                        <td className="is-num">
                          {formatDate(appointment.datetime).date}
                        </td>
                        <td>{appointment.branch?.name}</td>
                        <td className="is-status">
                          <span
                            className={`ap-status ${statusClass(appointment.status)}`}
                          >
                            {appointment.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {displayedAppointment && (
          <section
            className="ap-panel ap-details"
            aria-label="Appointment details"
          >
            <div className="ap-info">
              <div className="ap-info-head">
                <div className="ap-field">
                  <span className="ap-label">Vehicle Number:</span>
                  <span className="ap-plate">
                    {displayedAppointment.numPlate}
                  </span>
                </div>
                <span
                  className={`ap-status ${statusClass(displayedAppointment.status)}`}
                >
                  {displayedAppointment.status}
                </span>
              </div>
              <dl className="ap-info-grid">
                <div className="ap-field">
                  <dt className="ap-label">Customer Name:</dt>
                  <dd className="ap-value">
                    {displayedAppointment.customerName || "—"}
                  </dd>
                </div>
                <div className="ap-field">
                  <dt className="ap-label">Mobile Number:</dt>
                  <dd className="ap-value">
                    {displayedAppointment.customerTelephone || "—"}
                  </dd>
                </div>
                <div className="ap-field">
                  <dt className="ap-label">Date:</dt>
                  <dd className="ap-value">
                    {formatDate(displayedAppointment.datetime).date}
                  </dd>
                </div>
                <div className="ap-field">
                  <dt className="ap-label">Time:</dt>
                  <dd className="ap-value">
                    {formatDate(displayedAppointment.datetime).time}
                  </dd>
                </div>
                <div className="ap-field">
                  <dt className="ap-label">Branch:</dt>
                  <dd className="ap-value">
                    {displayedAppointment.branch?.name || "—"}
                  </dd>
                </div>
                <div className="ap-field ap-field--wide">
                  <dt className="ap-label">Description:</dt>
                  <dd className="ap-value ap-value--text">
                    {displayedAppointment.description || "—"}
                  </dd>
                </div>
              </dl>
            </div>

            {displayedAppointment.status === "PENDING" && (
              <div className="ap-actions">
                <button
                  type="button"
                  className="ap-btn ap-btn--primary"
                  onClick={handleCreateJobcard}
                >
                  Create Jobcard
                </button>
                <button
                  type="button"
                  className="ap-btn ap-btn--secondary"
                  onClick={handleEdit}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="ap-btn ap-btn--danger"
                  onClick={handleCancelClick}
                >
                  Cancel
                </button>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

export default Appointment;
