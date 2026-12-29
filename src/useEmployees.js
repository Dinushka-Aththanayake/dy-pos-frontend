// useEmployees.js - The employee list for the screens that let you choose one
import { useCallback, useEffect, useState } from "react";
import { getJson } from "./posApi";

export const useEmployees = () => {
  const [employees, setEmployees] = useState([]);
  const [employeesError, setEmployeesError] = useState("");

  const loadEmployees = useCallback(() => {
    setEmployeesError("");
    getJson("/employees/findAll")
      .then((data) => setEmployees(Array.isArray(data) ? data : []))
      .catch((error) =>
        setEmployeesError(`Employee list not loaded: ${error.message}`)
      );
  }, []);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  return { employees, employeesError, loadEmployees };
};
