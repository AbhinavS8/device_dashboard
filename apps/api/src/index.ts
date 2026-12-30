import { createApp } from "./app.js";
import { User } from "./auth/user.model.js";
import { loadConfig } from "./config.js";
import { Device } from "./devices/device.model.js";
import { createLogger } from "./logger.js";
import mongoose from "mongoose";
import { Reading } from "./telemetry/reading.model.js";
import { startIngest } from "./ingest/mqtt-client.js";
import { createBrokerAdmin } from "./broker/broker-admin.js";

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

  app.listen(config.PORT, (error) => {
    if (error) {
      throw error;
    }
    logger.info(`API listening on port ${config.PORT}`);
  });

  startIngest(config.MQTT_URL, config.MQTT_PASSWORD, logger);
} catch (err) {
  logger.fatal({ err }, "could not connect to mongodb");
  process.exit(1);
}

