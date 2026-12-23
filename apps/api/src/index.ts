import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createLogger } from "./logger.js";
import mongoose from "mongoose";

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
const app = createApp(logger);
try {
  await mongoose.connect(config.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
} catch (err) {
  logger.fatal({ err }, "could not connect to mongodb");
  process.exit(1);
}

app.listen(config.PORT, (error) => {
  if (error) {
    throw error;
  }
  logger.info(`API listening on port ${config.PORT}`);
});
