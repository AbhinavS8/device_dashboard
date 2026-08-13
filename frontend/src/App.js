import React from "react";
import "./App.css";
import SocketMessages from "./components/websocket";
import AuthForms from "./components/AuthForms";
import { AuthProvider, useAuth } from "./context/AuthContext";

function MainContent() {
  const { user, logout, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ textAlign: "center", paddingTop: 100, color: "#aaa" }}>
        Loading IoT Dashboard...
      </div>
    );
  }

  return (
    <div
      style={{
        maxWidth: 900,
        margin: "0 auto",
        padding: "32px 16px",
      }}
    >
      <header
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 32,
          borderBottom: "1px solid #333",
          paddingBottom: 16,
        }}
      >
        <h1
          style={{
            margin: 0,
            fontWeight: 700,
            fontSize: "2.2rem",
            color: "#90caf9",
          }}
        >
          IoT Device Dashboard
        </h1>

        {user && (
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <span style={{ fontSize: "0.95rem", color: "#bbb" }}>
              Welcome, <strong style={{ color: "#fff" }}>{user.username}</strong>
            </span>
            <button
              onClick={logout}
              style={{
                background: "#333",
                color: "#ff8a80",
                border: "1px solid #555",
                borderRadius: 6,
                padding: "6px 14px",
                fontWeight: 600,
                fontSize: "0.85rem",
                cursor: "pointer",
              }}
            >
              Sign Out
            </button>
          </div>
        )}
      </header>

      {!user ? <AuthForms /> : <SocketMessages />}
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <div
        style={{
          minHeight: "100vh",
          background: "#181818",
          color: "#f1f1f1",
          fontFamily: "'Segoe UI', 'Roboto', 'Arial', sans-serif",
          padding: 0,
          margin: 0,
          boxSizing: "border-box",
        }}
      >
        <MainContent />
      </div>
    </AuthProvider>
  );
}

export default App;
