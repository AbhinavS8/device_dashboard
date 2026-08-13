import React, { useState } from "react";
import { useAuth } from "../context/AuthContext";

export default function AuthForms() {
  const { login, register } = useAuth();
  const [isLoginTab, setIsLoginTab] = useState(true);

  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (isLoginTab) {
        const res = await login(email, password);
        if (!res.success) setError(res.message);
      } else {
        const res = await register(username, email, password);
        if (!res.success) setError(res.message);
      }
    } catch (err) {
      setError("An unexpected error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        maxWidth: 420,
        margin: "40px auto",
        background: "#23272a",
        borderRadius: 12,
        padding: 28,
        boxShadow: "0 8px 24px rgba(0,0,0,0.3)",
        color: "#f1f1f1",
      }}
    >
      <div style={{ display: "flex", marginBottom: 24, borderBottom: "1px solid #333" }}>
        <button
          onClick={() => { setIsLoginTab(true); setError(""); }}
          style={{
            flex: 1,
            padding: "12px 0",
            background: "none",
            border: "none",
            borderBottom: isLoginTab ? "3px solid #1976d2" : "none",
            color: isLoginTab ? "#90caf9" : "#aaa",
            fontWeight: 600,
            fontSize: "1.05rem",
            cursor: "pointer",
          }}
        >
          Login
        </button>
        <button
          onClick={() => { setIsLoginTab(false); setError(""); }}
          style={{
            flex: 1,
            padding: "12px 0",
            background: "none",
            border: "none",
            borderBottom: !isLoginTab ? "3px solid #1976d2" : "none",
            color: !isLoginTab ? "#90caf9" : "#aaa",
            fontWeight: 600,
            fontSize: "1.05rem",
            cursor: "pointer",
          }}
        >
          Register
        </button>
      </div>

      {error && (
        <div
          style={{
            background: "#d32f2f22",
            border: "1px solid #d32f2f",
            color: "#ff8a80",
            padding: "10px 14px",
            borderRadius: 6,
            marginBottom: 18,
            fontSize: "0.9rem",
          }}
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {!isLoginTab && (
          <div>
            <label style={{ display: "block", marginBottom: 6, fontSize: "0.9rem", color: "#bbb" }}>
              Username
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. johndoe"
              style={{
                width: "100%",
                padding: "10px 14px",
                borderRadius: 6,
                border: "1px solid #444",
                background: "#181818",
                color: "#fff",
                fontSize: "1rem",
                boxSizing: "border-box",
              }}
            />
          </div>
        )}

        <div>
          <label style={{ display: "block", marginBottom: 6, fontSize: "0.9rem", color: "#bbb" }}>
            Email Address
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="user@example.com"
            style={{
              width: "100%",
              padding: "10px 14px",
              borderRadius: 6,
              border: "1px solid #444",
              background: "#181818",
              color: "#fff",
              fontSize: "1rem",
              boxSizing: "border-box",
            }}
          />
        </div>

        <div>
          <label style={{ display: "block", marginBottom: 6, fontSize: "0.9rem", color: "#bbb" }}>
            Password
          </label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            style={{
              width: "100%",
              padding: "10px 14px",
              borderRadius: 6,
              border: "1px solid #444",
              background: "#181818",
              color: "#fff",
              fontSize: "1rem",
              boxSizing: "border-box",
            }}
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          style={{
            marginTop: 8,
            background: "#1976d2",
            color: "#fff",
            border: "none",
            borderRadius: 6,
            padding: "12px",
            fontWeight: 600,
            fontSize: "1rem",
            cursor: loading ? "wait" : "pointer",
            opacity: loading ? 0.7 : 1,
            transition: "background 0.2s",
          }}
        >
          {loading ? "Processing..." : isLoginTab ? "Sign In" : "Create Account"}
        </button>
      </form>
    </div>
  );
}
