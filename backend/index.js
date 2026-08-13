const express = require("express");
const cors = require("cors");
const http = require("http");
const socketio = require("socket.io");

require("./config/env.js");
const databaseConnection = require("./config/database.js");
const mqttService = require("./services/mqttService.js");
const subscriptionService = require("./services/subscriptionService.js");
const authService = require("./services/authService.js");
const User = require("./models/user.js");

const authRoutes = require("./routes/authRoutes");
const subscriptionRoutes = require("./routes/subscriptionRoutes");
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

    // Boot auto-resubscribe for existing database subscriptions
    await subscriptionService.initSubscriptions();

    app.use("/api", rateLimiter);
    app.use("/api/v1", authRoutes);
    app.use("/api/v1", subscriptionRoutes);
    app.use("/api/v1", topicRoutes);
    app.use("/api", topicRoutes); // Legacy fallback endpoint support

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

    // Socket.IO authentication middleware (Strict Authentication)
    io.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth?.token || 
                      (socket.handshake.headers?.authorization && socket.handshake.headers.authorization.split(" ")[1]);

        if (!token) {
          return next(new Error("Authentication error: Token required"));
        }

        const decoded = authService.verifyToken(token);
        const user = await User.findById(decoded.id);

        if (!user) {
          return next(new Error("Authentication error: User no longer exists"));
        }

        socket.user = user;
        next();
      } catch (err) {
        logger.warn("Socket authentication failed", { error: err.message });
        return next(new Error("Authentication error: Invalid or expired token"));
      }
    });

    // Socket.IO connections & room subscriptions
    io.on("connection", async (socket) => {
      logger.info("Socket client connected", { socketId: socket.id, userId: socket.user?._id });
      socket.emit("newMessage", { from: "Server", text: "Welcome!", createdAt: Date.now() });

      // Join rooms for user's subscriptions
      try {
        const userSubs = await subscriptionService.getUserSubscriptions(socket.user._id);
        for (const sub of userSubs) {
          socket.join(`topic:${sub.topic}`);
        }
      } catch (err) {
        logger.error("Failed to join socket rooms for user subscriptions", { error: err.message });
      }

      socket.on("subscribeTopic", async (topic) => {
        logger.info("Received subscription request via socket", { socketId: socket.id, topic });
        socket.join(`topic:${topic}`);
        try {
          await subscriptionService.addSubscription(socket.user._id, topic);
        } catch (err) {
          logger.warn("Could not save socket subscription to DB", { error: err.message });
        }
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
