const express = require("express");
const cors = require("cors");
const http = require("http");
const socketio = require("socket.io");

require("./config/env.js");
const databaseConnection = require("./config/database.js");
const mqttService = require("./services/mqttService.js");
const topicRoutes = require("./routes/topicRoutes");
const errorHandler = require("./middleware/errorHandler");
const rateLimiter = require("./middleware/rateLimiter");
const AppError = require("./utils/AppError");
const logger = require("./utils/logger");

process.on("uncaughtException", (err) => {
  logger.error("UNCAUGHT EXCEPTION! Shutting down...", { error: err.message, stack: err.stack });
  process.exit(1);
});

(async () => {
  try {
    logger.info("Attempting to connect to MongoDB...");
    await databaseConnection();

    const app = express();
    app.use(express.json());
    app.use(cors());

    const server = http.createServer(app);
    const io = socketio(server, {
      cors: {
        origin: process.env.CORS_ORIGIN || "*",
        methods: ["GET", "POST"]
      }
    });

    mqttService.initialize(io);

    app.use("/api", rateLimiter);
    app.use("/api", topicRoutes);

    app.get("/", (req, res) => {
      res.json({ message: "IoT Device Dashboard API" });
    });

    app.get("/ping", (_req, res) => {
      res.json({ msg: "Ping Successful" });
    });

    // Catch 404 routes and forward to error handler
    app.use((req, _res, next) => {
      next(new AppError(`Can't find ${req.originalUrl} on this server!`, 404));
    });

    // Global Error Handler Middleware
    app.use(errorHandler);

    // Socket.IO connections
    io.on("connection", (socket) => {
      logger.info("Socket client connected", { socketId: socket.id });
      socket.emit("newMessage", { from: "Server", text: "Welcome!", createdAt: Date.now() });

      socket.on("subscribeTopic", (topic) => {
        logger.info("Received subscription request via socket", { socketId: socket.id, topic });
        mqttService.subscribe(topic);
      });

      socket.on("disconnect", () => {
        logger.info("Socket client disconnected", { socketId: socket.id });
      });
    });

    const port = process.env.PORT || 5000;
    server.listen(port, () => {
      logger.info(`Server running on port ${port}`, { port, env: process.env.NODE_ENV || "development" });
    });

    process.on("unhandledRejection", (err) => {
      logger.error("UNHANDLED REJECTION! Shutting down...", { error: err.message, stack: err.stack });
      server.close(() => {
        process.exit(1);
      });
    });

  } catch (error) {
    logger.error("Application failed to start:", { error: error.message, stack: error.stack });
    process.exit(1);
  }
})();
