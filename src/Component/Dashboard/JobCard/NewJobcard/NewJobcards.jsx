import { useState, useRef } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import "./NewJobcards.css";
import { IconButton } from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import {
  formatDateToISODate,
  formatDateToTime,
  getTodayDate,
} from "../../../../utils";
import { postJson } from "../../../../posApi";
import { explainBookingError, findBookingProblems } from "../../../../bookingErrors";
import { useEmployees } from "../../../../useEmployees";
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

function NewJobcards() {
  const navigate = useNavigate();
  const location = useLocation();
  const { appointments, jobcard } = location.state || {};
  const [appointment, setAppointment] = useState(appointments);
  const [editJobCard, setEditJobCard] = useState(jobcard);
  const {
    employees: employee,
    employeesError,
    loadEmployees,
  } = useEmployees();
  const [saving, setSaving] = useState(false);
  // Locks at once; the disabled button only appears after the next redraw
  const savingRef = useRef(false);

  // From the job card being edited, or from the appointment it starts with
  const source = editJobCard || appointment;
  const picker = useCustomerPicker({
    name: source?.customerName,
    telephone: source?.customerTelephone,
    numPlate: source?.numPlate,
  });

  const [jobCard, setJobCard] = useState(() => {
    if (editJobCard) {
      return {
        ...editJobCard,
        jobs: editJobCard.jobs.map((job) => ({
          ...job,
          charge: job.charge || 0,
          startTime: job.startTime ? new Date(job.startTime) : undefined,
          expectedEndTime: job.expectedEndTime
            ? new Date(job.expectedEndTime)
            : undefined,
          endTime: job.endTime ? new Date(job.endTime) : undefined,
          employeeId: job.employee.id || null,
        })),
      };
    } else {
      return {
        completed: "",
        branchId: 1,
        jobs: [
          {
            title: "",
            charge: 0,
            startTime: undefined,
            expectedEndTime: undefined,
            endTime: undefined,
            employeeId: null,
          },
        ],
      };
    }
  });

  const handleJobChange = (index, field, value) => {
    const updatedJobs = [...jobCard.jobs];
    if (field === "charge") {
      updatedJobs[index][field] = parseInt(value, 10) || 0;
    } else if (field === "employeeId") {
      updatedJobs[index][field] = value ? parseInt(value, 10) : null;
    } else if (field.endsWith("Time")) {
      updatedJobs[index][field] = new Date(
        formatDateToISODate(getTodayDate(), value)
      );
    } else {
      updatedJobs[index][field] = value;
    }
    setJobCard({ ...jobCard, jobs: updatedJobs });
  };

  const addNewJob = () => {
    setJobCard({
      ...jobCard,
      jobs: [
        ...jobCard.jobs,
        {
          title: "",
          charge: 0,
          startTime: undefined,
          expectedEndTime: undefined,
          endTime: undefined,
          employeeId: null,
        },
      ],
    });
  };

  const deleteJob = async (index) => {
    const jobToDelete = jobCard.jobs[index];

    // If job has an ID, call the delete API
    if (jobToDelete.id) {
      try {
        await postJson("/jobs/delete", { id: jobToDelete.id });
        await showDialog({
          type: "info",
          message: "Job deleted successfully!",
        });
      } catch (error) {
        // Already deleted when an earlier reply was lost
        if (error.message !== "Job not found") {
          await showDialog({
            type: "error",
            title: "Delete Failed",
            message: `The job was not deleted. ${error.message}`,
          });
          return;
        }
      }
    }

    // Remove job from frontend state
    const updatedJobs = jobCard.jobs.filter((_, i) => i !== index);
    setJobCard({ ...jobCard, jobs: updatedJobs });
  };

  // Checked before anything is saved, so a job card is not left half made
  const findProblems = () => {
    const problems = findBookingProblems(picker);
    jobCard.jobs.forEach((job, index) => {
      const missing = [
        !job.title?.trim() && "job name",
        !job.employeeId && "employee",
      ].filter(Boolean);
      if (missing.length > 0) {
        problems.push(
          `Job ${index + 1}: enter the ${missing.join(" and ")}, or delete this row.`
        );
      }
    });
    return problems;
  };

  const submitJobCard = async () => {
    if (savingRef.current) return;
    const problems = findProblems();
    if (problems.length > 0) {
      await showDialog({
        type: "error",
        title: "Job Card Not Saved",
        message: problems.join("\n"),
      });
      return;
    }

    savingRef.current = true;
    setSaving(true);
    const { jobs, ...formattedJobCard } = {
      ...jobCard,
      numPlate: picker.numPlate.trim(),
      customerName: picker.name,
      customerTelephone: picker.telephone,
      branchId: 1,
    };
    // Ids are kept, so another try updates the job card and does not add a second
    let jobCardId = jobCard.id;
    const savedJobs = jobs.map((job) => ({ ...job }));
    let failedJob = "";

    try {
      const saved = await postJson("/jobcards/upsert", formattedJobCard);
      jobCardId = saved.id;

      for (const [index, job] of savedJobs.entries()) {
        failedJob = `Job ${index + 1} (${job.title}): `;
        const savedJob = await postJson("/jobs/upsert", {
          ...job,
          jobCardId: jobCardId,
          charge: parseInt(job.charge, 10) || 0,
          employeeId: parseInt(job.employeeId, 10),
          startTime: job.startTime ? job.startTime.toISOString() : undefined,
          expectedEndTime: job.expectedEndTime
            ? job.expectedEndTime.toISOString()
            : undefined,
          endTime: job.endTime ? job.endTime.toISOString() : undefined,
        });
        job.id = savedJob.id;
      }

      await showDialog({
        type: "info",
        message: "Job card and jobs submitted successfully!",
      });
      navigate("/jobcard");
    } catch (error) {
      console.error("Error submitting job card:", error);
      if (jobCardId) {
        setJobCard((current) => ({ ...current, id: jobCardId, jobs: savedJobs }));
      }
      await showDialog({
        type: "error",
        title: "Job Card Not Saved",
        message: failedJob
          ? `Job card ${jobCardId} was saved, but not all of its jobs.\n` +
            `${failedJob}${explainBookingError(error, picker)}\n` +
            "Correct this and submit again."
          : `The job card was not saved.\n${explainBookingError(error, picker)}`,
      });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="job-card1">
      <div className="secnew-jobcard">
        <CustomerFields
          picker={picker}
          idPrefix="jobcard"
          fieldClassName="form-group"
        />

        <table className="job-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Job</th>
              <th>Charge</th>
              <th>Start Time</th>
              <th>Expected Endtime</th>
              <th>End Time</th>
              <th>Employee</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {jobCard.jobs.map((job, index) => (
              <tr key={index}>
                <td>{index + 1}</td>
                <td>
                  <input
                    type="text"
                    value={job.title || ""}
                    onChange={(e) =>
                      handleJobChange(index, "title", e.target.value)
                    }
                  />
                </td>
                <td>
                  <input
                    type="number"
                    value={job.charge || ""}
                    onChange={(e) =>
                      handleJobChange(index, "charge", e.target.value)
                    }
                  />
                </td>
                <td>
                  <input
                    type="time"
                    value={job.startTime ? formatDateToTime(job.startTime) : ""}
                    onChange={(e) =>
                      handleJobChange(index, "startTime", e.target.value)
                    }
                  />
                </td>
                <td>
                  <input
                    type="time"
                    value={
                      job.expectedEndTime
                        ? formatDateToTime(job.expectedEndTime)
                        : ""
                    }
                    onChange={(e) =>
                      handleJobChange(index, "expectedEndTime", e.target.value)
                    }
                  />
                </td>
                <td>
                  <input
                    type="time"
                    value={job.endTime ? formatDateToTime(job.endTime) : ""}
                    onChange={(e) =>
                      handleJobChange(index, "endTime", e.target.value)
                    }
                  />
                </td>
                <td>
                  <select
                    value={job.employeeId || ""}
                    onChange={(e) =>
                      handleJobChange(index, "employeeId", e.target.value)
                    }
                  >
                    <option value="" disabled>
                      Select employee
                    </option>
                    {employee.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.firstName}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <IconButton onClick={() => deleteJob(index)} color="error">
                    <DeleteIcon />
                  </IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {employeesError && (
          <LoadError message={employeesError} onRetry={loadEmployees} />
        )}

        <div className="button-group11">
          <button className="add-job-btn" onClick={addNewJob}>
            Add New Job
          </button>
          <button
            className="add-job-cancalbtn"
            onClick={() => navigate("/jobcard")}
          >
            Cancel
          </button>
          <button className="proceed-btn" onClick={submitJobCard} disabled={saving}>
            {saving ? "Saving..." : "Submit Job Card"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default NewJobcards;
