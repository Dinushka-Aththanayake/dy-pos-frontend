import React, { useEffect, useState } from "react";
import "./Account.css";
import { useNavigate } from "react-router-dom";
import { getJson, postJson } from "../../../posApi";
import { useEmployees } from "../../../useEmployees";
import LoadError from "../LoadError/LoadError";

// Utility for showing dialogs
const showDialog = async (options) => {
  if (window.electronAPI && window.electronAPI.showMessageBox) {
    await window.electronAPI.showMessageBox(options);
  } else {
    window.alert(options.message || options.title || '');
  }
};

// Utility for showing prompt dialogs
const showPrompt = async (options) => {
  if (window.electronAPI && window.electronAPI.showPromptBox) {
    return await window.electronAPI.showPromptBox(options);
  } else {
    return window.prompt(options.message || options.title || '', options.defaultValue || '');
  }
};

function Account() {
  const navigation = useNavigate();
  const { employees, employeesError, loadEmployees } = useEmployees();
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!selectedEmployeeId) return undefined;

    const controller = new AbortController();
    setLoadError("");
    getJson(`/employees/search?id=${selectedEmployeeId}`, {
      signal: controller.signal,
    })
      .then((data) => {
        const found = Array.isArray(data) ? data[0] : null;
        setSelectedEmployee(found ?? null);
        setIsEditing(false);
        if (!found) setLoadError("This employee was not found.");
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        // Do not leave the previous employee's details on the screen
        setSelectedEmployee(null);
        setIsEditing(false);
        setLoadError(`Employee details not loaded: ${err.message}`);
      });
    return () => controller.abort();
  }, [selectedEmployeeId, reloadKey]);

  // The server gives no reason when the username is already used
  const explainSaveError = async (error, { id, username }) => {
    if (error.status !== 500) return error.message;
    const matches = await getJson(
      `/employees/search?username=${encodeURIComponent(username)}`
    ).catch(() => []);
    const usedByOther =
      Array.isArray(matches) && matches.some((found) => found.id !== id);
    return usedByOther ? "Username already exists" : error.message;
  };

  const handleSave = async () => {
    if (!selectedEmployee) return;

    const { password, ...employeeData } = selectedEmployee;

    try {
      await postJson("/employees/update", employeeData);
      await showDialog({
        type: 'info',
        message: 'Employee details updated successfully.'
      });
      setIsEditing(false);
    } catch (err) {
      await showDialog({
        type: 'error',
        title: 'Update Failed',
        message: await explainSaveError(err, employeeData)
      });
    }
  };

  const handleChangePassword = async () => {
    if (!selectedEmployee?.id) return;

    const newPassword = await showPrompt({
      title: 'Change Password',
      message: 'Enter new password:',
      defaultValue: ''
    });
    if (!newPassword || newPassword.trim() === "") {
      await showDialog({
        type: 'error',
        title: 'Invalid Password',
        message: 'Password cannot be empty.'
      });
      return;
    }

    try {
      await postJson("/employees/changePassword", {
        id: selectedEmployee.id,
        newPassword,
      });
      await showDialog({
        type: 'info',
        message: 'Password changed successfully.'
      });
    } catch (err) {
      await showDialog({
        type: 'error',
        title: 'Password Change Failed',
        message: err.message
      });
    }
  };

  const handleChange = (field, value) => {
    setSelectedEmployee({ ...selectedEmployee, [field]: value });
  };

  return (
    <div className="container">
      <h2 className="title1">User Details</h2>
      <div className="search-container">
        <select
          className="search-input"
          value={selectedEmployeeId}
          onChange={(e) => setSelectedEmployeeId(e.target.value)}
        >
          <option value="" disabled>
            Select employee
          </option>
          {employees.map((emp) => (
            <option key={emp.id} value={emp.id}>
              {emp.firstName}
            </option>
          ))}
        </select>
      </div>
      {employeesError && (
        <LoadError message={employeesError} onRetry={loadEmployees} />
      )}
      {loadError && (
        <LoadError
          message={loadError}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      )}

      
        <div className="form">
          <label className="label">Username:</label>
          <input
            type="text"
            className="input1"
            value={selectedEmployee?.username || ""}
            onChange={(e) => handleChange("username", e.target.value)}
            readOnly={!isEditing}
          />

          <label className="label">First Name:</label>
          <input
            type="text"
            className="input1"
            value={selectedEmployee?.firstName || ""}
            onChange={(e) => handleChange("firstName", e.target.value)}
            readOnly={!isEditing}
          />

          <label className="label">Last Name:</label>
          <input
            type="text"
            className="input1"
            value={selectedEmployee?.lastName || ""}
            onChange={(e) => handleChange("lastName", e.target.value)}
            readOnly={!isEditing}
          />

          <label className="label">Address:</label>
          <input
            type="text"
            className="input1"
            value={selectedEmployee?.address || ""}
            onChange={(e) => handleChange("address", e.target.value)}
            readOnly={!isEditing}
          />

          <label className="label">Mobile Number:</label>
          <input
            type="text"
            className="input1"
            value={selectedEmployee?.telephone || ""}
            onChange={(e) => handleChange("telephone", e.target.value)}
            readOnly={!isEditing}
          />

          <label className="label">Password:</label>
          <input
            type="password"
            className="input1"
            value="*********"
            readOnly
          />

          <label className="label">Basic Salary:</label>
          <input
            type="number"
            className="input1"
            value={selectedEmployee?.basic_salary || ""}
            onChange={(e) => handleChange("basic_salary", e.target.value)}
            readOnly={!isEditing}
          />
          
          <label className="label">Role:</label>
          <input
            type="text"
            className="input1"
            value={selectedEmployee?.role || ""}
            readOnly
          />

          <div
            className="account-btn-group"
            style={{ display: "flex", justifyContent: "right" }}
          >
            {!isEditing ? (
              <button
                className="edit-button"
                style={{ marginLeft: "10px" }}
                onClick={() => setIsEditing(true)}
              >
                Edit
              </button>
            ) : (
              <button
                className="edit-button"
                style={{ marginLeft: "10px" }}
                onClick={handleSave}
              >
                Save
              </button>
            )}
            <button
              className="edit-button"
              style={{ marginLeft: "10px" }}
              onClick={handleChangePassword}
            >
              Change Password
            </button>
            <button className="edit-button" style={{ marginLeft: "10px" }}
            onClick={()=> navigation("new")}>
              Register Users
            </button>
          </div>
        </div>
      
    </div>
  );
}

export default Account;
