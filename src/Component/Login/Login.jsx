import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Visibility, VisibilityOff } from "@mui/icons-material"; // Import icons
import "./Login.css";
import loginImage from "../../assets/login.png";
import { postJson } from "../../posApi";

// Utility for showing dialogs
const showDialog = async (options) => {
  if (window.electronAPI && window.electronAPI.showMessageBox) {
    await window.electronAPI.showMessageBox(options);
  } else {
    window.alert(options.message || options.title || "");
  }
};

const Login = () => {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate(); // Initialize navigation

  const handleLogin = async (e) => {
    e.preventDefault();
    setError(""); // Reset error message

    try {
      const data = await postJson("/auth/login", { username, password });
      localStorage.setItem("access_token", data.access_token);
      localStorage.setItem("employee", JSON.stringify(data.employee));
      await showDialog({
        type: "info",
        message: "Login successful!",
      });
      navigate("/billing"); // Navigate to DashboardLayout
    } catch (err) {
      await showDialog({
        type: "error",
        title: "Login Failed",
        message: err.message,
      });
    }
  };

  return (
    <div className="login-container1">
      {/* Exit button for Electron */}
      <button
        className="exit-button"
        onClick={() => {
          if (window.electronAPI && window.electronAPI.closeWindow) {
            window.electronAPI.closeWindow();
          } else {
            window.close(); // fallback for browser
          }
        }}
        style={{
          position: "absolute",
          top: 20,
          right: 20,
          background: "transparent",
          border: "none",
          color: "white",
          fontSize: "1.1rem",
          fontWeight: "bold",
          cursor: "pointer",
          zIndex: 1000,
        }}
      >
        Exit
      </button>
      <img src={loginImage} alt="" className="login-img" />
      <div className="login-box">
        <h2>Login</h2>
        {error && <p className="error-message">{error}</p>}
        <form onSubmit={handleLogin}>
          <input
            type="text"
            placeholder="Username"
            className="input-field"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />

          {/* Password field with eye icon */}
          <div className="password-container">
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Password"
              className="input-field"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <span
              className="eye-icon"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <VisibilityOff /> : <Visibility />}
            </span>
          </div>

          <button type="submit" className="login-button">
            Login
          </button>
        </form>
      </div>
    </div>
  );
};

export default Login;
