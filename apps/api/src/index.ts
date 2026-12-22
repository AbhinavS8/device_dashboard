import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createLogger } from "./logger.js";

const config = loadConfig();
const logger = createLogger(config.LOG_LEVEL);
const app = createApp(logger);

app.listen(config.PORT, (error) => {
  if (error) {
    throw error;
  }
  logger.info(`API listening on port ${config.PORT}`);
});
