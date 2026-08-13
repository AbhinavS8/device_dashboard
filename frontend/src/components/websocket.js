import React, { useEffect, useState, useCallback } from "react";
import io from "socket.io-client";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { useAuth } from "../context/AuthContext";

let socket;

export default function SocketMessages() {
  const { token } = useAuth();
  const [topicData, setTopicData] = useState({});
  const [subscribedTopics, setSubscribedTopics] = useState([]);
  const [inputTopic, setInputTopic] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchTopicData = useCallback(async (topic) => {
    try {
      const res = await fetch(`http://localhost:5000/api/v1/telemetry?topic=${encodeURIComponent(topic)}&limit=100`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const result = await res.json();
      if (result.status === "success") {
        setTopicData((prev) => ({ ...prev, [topic]: result.data.reverse() }));
      } else {
        // Fallback to legacy endpoint
        const legacyRes = await fetch(`http://localhost:5000/api/topic/${encodeURIComponent(topic)}`);
        const legacyData = await legacyRes.json();
        setTopicData((prev) => ({ ...prev, [topic]: legacyData }));
      }
    } catch (err) {
      console.error("Failed to fetch topic data", err);
    }
  }, [token]);

  const fetchSubscriptions = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("http://localhost:5000/api/v1/subscriptions", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json();
      if (data.status === "success") {
        const topics = data.data.map((sub) => sub.topic);
        setSubscribedTopics(topics);
        topics.forEach((t) => fetchTopicData(t));
      }
    } catch (err) {
      console.error("Failed to fetch subscriptions", err);
    } finally {
      setLoading(false);
    }
  }, [token, fetchTopicData]);

  // Initialize Socket.IO connection with auth token
  useEffect(() => {
    socket = io("http://localhost:5000", {
      auth: { token },
    });

    socket.on("connect", () => {
      console.log("Connected to Socket.IO server");
    });

    socket.on("connect_error", (err) => {
      console.error("Socket authentication/connection error:", err.message);
    });

    socket.on("sensorUpdate", (data) => {
      fetchTopicData(data.topic);
    });

    return () => {
      if (socket) {
        socket.off("connect");
        socket.off("connect_error");
        socket.off("sensorUpdate");
        socket.disconnect();
      }
    };
  }, [token, fetchTopicData]);

  // Fetch initial saved subscriptions from backend API
  useEffect(() => {
    if (!token) return;

    fetchSubscriptions();
  }, [token, fetchSubscriptions]);

  const handleSubscribe = async (e) => {
    e.preventDefault();
    if (!inputTopic || subscribedTopics.includes(inputTopic)) return;

    const topicToAdd = inputTopic.trim();

    try {
      // Persist subscription in backend DB
      const res = await fetch("http://localhost:5000/api/v1/subscriptions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ topic: topicToAdd }),
      });

      const data = await res.json();
      if (data.status === "success" || res.ok) {
        if (socket) {
          socket.emit("subscribeTopic", topicToAdd);
        }
        setSubscribedTopics((prev) => [...prev, topicToAdd]);
        fetchTopicData(topicToAdd);
        setInputTopic("");
      }
    } catch (err) {
      console.error("Failed to add subscription", err);
    }
  };

  const handleUnsubscribe = async (topicToRemove) => {
    try {
      const res = await fetch(`http://localhost:5000/api/v1/subscriptions/${encodeURIComponent(topicToRemove)}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (res.ok) {
        setSubscribedTopics((prev) => prev.filter((t) => t !== topicToRemove));
        setTopicData((prev) => {
          const updated = { ...prev };
          delete updated[topicToRemove];
          return updated;
        });
      }
    } catch (err) {
      console.error("Failed to remove subscription", err);
    }
  };

  return (
    <div>
      <form
        onSubmit={handleSubscribe}
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 32,
          background: "#23272a",
          padding: 16,
          borderRadius: 8,
          boxShadow: "0 2px 8px rgba(0,0,0,0.2)",
          alignItems: "center",
        }}
      >
        <input
          type="text"
          value={inputTopic}
          onChange={(e) => setInputTopic(e.target.value)}
          placeholder="Enter topic name (e.g. sensors/temperature)"
          style={{
            flex: 1,
            minWidth: 180,
            padding: "10px 14px",
            borderRadius: 6,
            border: "none",
            background: "#181818",
            color: "#f1f1f1",
            fontSize: "1rem",
            outline: "none",
          }}
        />
        <button
          type="submit"
          style={{
            background: "#1976d2",
            color: "#fff",
            border: "none",
            borderRadius: 6,
            padding: "10px 18px",
            fontWeight: 600,
            fontSize: "1rem",
            cursor: "pointer",
            transition: "background 0.2s",
          }}
        >
          Subscribe
        </button>
      </form>

      {loading ? (
        <p style={{ textAlign: "center", color: "#aaa" }}>Loading subscriptions...</p>
      ) : subscribedTopics.length === 0 ? (
        <p style={{ textAlign: "center", color: "#888", marginTop: 40 }}>
          No active subscriptions. Enter an MQTT topic above to start visualizing live telemetry.
        </p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
          {subscribedTopics.map((topic) => (
            <div
              key={topic}
              style={{
                background: "#23272a",
                borderRadius: 8,
                padding: 20,
                boxShadow: "0 2px 8px rgba(0,0,0,0.15)",
                width: "100%",
                overflowX: "auto",
                boxSizing: "border-box",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 16,
                }}
              >
                <h3
                  style={{
                    color: "#90caf9",
                    fontWeight: 600,
                    fontSize: "1.3rem",
                    margin: 0,
                  }}
                >
                  {topic}
                </h3>
                <button
                  onClick={() => handleUnsubscribe(topic)}
                  style={{
                    background: "#d32f2f",
                    color: "#fff",
                    border: "none",
                    borderRadius: 6,
                    padding: "6px 12px",
                    fontWeight: 600,
                    fontSize: "0.85rem",
                    cursor: "pointer",
                  }}
                >
                  Unsubscribe
                </button>
              </div>

              <ResponsiveContainer width="100%" height={300}>
                <LineChart
                  data={(topicData[topic] || []).map((entry) => ({
                    value: typeof entry.data === "object" ? entry.data.val || entry.data.value || JSON.stringify(entry.data) : entry.data,
                    timestamp: new Date(entry.timestamp).toLocaleTimeString(),
                  }))}
                  margin={{ top: 5, right: 30, left: 20, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#444" />
                  <XAxis dataKey="timestamp" stroke="#f1f1f1" />
                  <YAxis stroke="#f1f1f1" />
                  <Tooltip
                    contentStyle={{ background: "#23272a", color: "#f1f1f1", border: "none" }}
                    labelStyle={{ color: "#90caf9" }}
                  />
                  <Legend wrapperStyle={{ color: "#f1f1f1" }} />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="#90caf9"
                    dot={false}
                    strokeWidth={2}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
