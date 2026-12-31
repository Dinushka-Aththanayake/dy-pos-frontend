import { useState, useEffect, useRef } from "react";
import "./NewAppoinment.css";
import { useNavigate, useLocation } from "react-router-dom";
import {
  formatClockTime,
  formatDateToISO,
  formatDateToLocalString,
} from "../../../../utils";
import { toSriLankaDay } from "../../../../billHelpers";
import { getJson, postJson } from "../../../../posApi";
import { explainBookingError, findBookingProblems } from "../../../../bookingErrors";
import { useCustomerPicker } from "../../../../useCustomerPicker";
import CustomerFields from "../../CustomerFields/CustomerFields";
import LoadError from "../../LoadError/LoadError";

// Utility for showing dialogs
const showDialog = async (options) => {
  if (window.electronAPI && window.electronAPI.showMessageBox) {
    await window.electronAPI.showMessageBox(options);
  } else {
    window.alert(options.message || options.title || "");
  }
};

function NewAppointment() {
  const navigate = useNavigate();
  const location = useLocation();
  const editAppointment = location.state?.appointmentsss || null;
  const picker = useCustomerPicker({
    name: editAppointment?.customerName,
    telephone: editAppointment?.customerTelephone,
    numPlate: editAppointment?.numPlate,
  });
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [appointments, setAppointments] = useState([]);
  const [filteredAppointments, setFilteredAppointments] = useState([]);
  const [description, setDescription] = useState("");
  const branchId = 1;
  const [saving, setSaving] = useState(false);
  // Locks at once; the disabled button only appears after the next redraw
  const savingRef = useRef(false);

  const [loadError, setLoadError] = useState("");

  // Pre-fill form fields if editing
  useEffect(() => {
    if (editAppointment) {
      setDescription(editAppointment.description || "");

      if (editAppointment.datetime) {
        const datetime = formatDateToLocalString(
          new Date(editAppointment.datetime)
        ).split(" ");
        const dateStr = datetime[0];
        const timeStr = datetime[1];
        setDate(dateStr);
        setTime(timeStr);
      }
    }
  }, [editAppointment]);

  const handleConfirm = async () => {
    if (savingRef.current) return;
    const problems = findBookingProblems(picker);
    if (!date || !time) problems.push("Choose the Date and the Time.");
    if (problems.length > 0) {
      await showDialog({
        type: "error",
        title: "Appointment Not Saved",
        message: problems.join("\n"),
      });
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const requestData = {
        numPlate: picker.numPlate.trim(),
        datetime: formatDateToISO(date, time),
        customerName: picker.name,
        customerTelephone: picker.telephone,
        branchId,
        description,
      };

      // Include ID for update
      if (editAppointment?.id) {
        requestData.id = editAppointment.id;
      }

      await postJson("/appointments/upsert", requestData);
      await showDialog({
        type: "info",
        message: editAppointment
          ? "Appointment updated successfully!"
          : "Appointment created successfully!",
      });
      navigate("/appoinment");
    } catch (error) {
      console.error("Error saving appointment:", error);
      await showDialog({
        type: "error",
        title: "Appointment Not Saved",
        message: `The appointment was not saved.\n${explainBookingError(error, picker)}`,
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const fetchAppointmentsByDate = async (selectedDate) => {
    setFilteredAppointments([]);
    setLoadError("");
    if (!selectedDate) return;

    try {
      const data = await getJson(
        `/appointments/search?afterDate=${formatDateToISO(selectedDate, "00:00")}&beforeDate=${formatDateToISO(selectedDate, "23:59:59.999")}`
      );
      const list = Array.isArray(data) ? data : [];
      setAppointments(list);
      setFilteredAppointments(list);
    } catch (error) {
      setAppointments([]);
      setLoadError(`Appointments not loaded: ${error.message}`);
    }
  };

  useEffect(() => {
    if (date) {
      fetchAppointmentsByDate(date);
    } else {
      setFilteredAppointments([]);
    }
  }, [date]);

  const formatDate = (datetime) => {
    const date = toSriLankaDay(datetime);
    const time = formatClockTime(datetime, {
      hour: "2-digit",
      minute: "2-digit",
    });
    return { date, time };
  };

  return (
    <div>
      <h2 style={{ color: "rgb(0, 51, 102)", marginBottom: "10px" }}>
        New Appointment
      </h2>
      <div className="new-appointment-container">
        <div className="appointment-form-box">
          <form onSubmit={(e) => e.preventDefault()}>
            <CustomerFields
              picker={picker}
              idPrefix="appointment"
              fieldClassName="form-group"
            />
            <div className="form-group">
              <label>Date:</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Time:</label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label>Description:</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </form>
          <div className="button-group">
            <button
              className="confirm-btn9"
              onClick={handleConfirm}
              disabled={saving}
            >
              {editAppointment ? "Update" : "Confirm"}
            </button>
            <button
              className="cancel-btn9"
              onClick={() => navigate("/appoinment")}
            >
              Cancel
            </button>
          </div>
        </div>

        <div className="appointment-list-box">
          <div className="new-appointment-header">
            <h2>Appointments</h2>
          </div>
          <table className="appointment-table">
            <thead>
              <tr>
                <th>Number Plate</th>
                <th>Time</th>
                <th>Branch</th>
              </tr>
            </thead>
            <tbody>
              {filteredAppointments.length > 0 ? (
                filteredAppointments.map((appointment, index) => (
                  <tr key={index}>
                    <td>{appointment.numPlate}</td>
                    <td>{formatDate(appointment.datetime).time}</td>
                    <td>{appointment.branch?.name || "N/A"}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="3" style={{ textAlign: "center" }}>
                    {loadError ? (
                      <LoadError
                        message={loadError}
                        onRetry={() => fetchAppointmentsByDate(date)}
                      />
                    ) : (
                      "No appointments for selected date."
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default NewAppointment;
