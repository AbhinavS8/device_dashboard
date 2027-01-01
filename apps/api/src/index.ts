import { createApp } from "./app.js";
import { User } from "./auth/user.model.js";
import { loadConfig } from "./config.js";
import { Device } from "./devices/device.model.js";
import { createLogger } from "./logger.js";
import mongoose from "mongoose";
import { Reading } from "./telemetry/reading.model.js";
import { startIngest } from "./ingest/mqtt-client.js";
import { createBrokerAdmin } from "./broker/broker-admin.js";
import { createServer } from "node:http";
import { createSocketServer, sendReading, sendStatus } from "./realtime/socket-server.js";
import { createOnlineTracker, resumeOnlineDevices } from "./realtime/online-tracker.js";

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
// A function, so /health/ready checks the connection on every request.
const isReady = () => mongoose.connection.readyState === mongoose.ConnectionStates.connected;

const authOptions = {
  jwtSecret: config.JWT_SECRET,
  secureCookie: config.NODE_ENV === "production",
};

try {
  await mongoose.connect(config.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  await User.init();
  await Device.init();
  await Reading.init();

  const brokerAdmin = await createBrokerAdmin(config.MQTT_URL, config.MQTT_PASSWORD, logger);
  await brokerAdmin.setUpRoles();

  const app = createApp(logger, isReady, authOptions, brokerAdmin);

  const httpServer = createServer(app);
  const io = createSocketServer(httpServer, config.JWT_SECRET, logger);

  httpServer.on("error", (err) => {
    logger.fatal({ err }, "http server error");
    process.exit(1);
  });

  httpServer.listen(config.PORT, () => {
    logger.info(`API listening on port ${config.PORT}`);
  });

  const tracker = createOnlineTracker((deviceId, online) => {
    sendStatus(io, deviceId, online);
  });

  await resumeOnlineDevices(tracker);

  startIngest(config.MQTT_URL, config.MQTT_PASSWORD, logger, (reading) => {
    sendReading(io, reading);
    tracker.seen(reading.deviceId);
  });
} catch (err) {
  logger.fatal({ err }, "could not connect to mongodb");
  process.exit(1);
}
