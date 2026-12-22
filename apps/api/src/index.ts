import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

const app = createApp();
const config = loadConfig();

app.listen(config.PORT, (error) => {
  if (error) {
    throw error;
  }
  console.log(`API listening on port ${config.PORT}`);
});
