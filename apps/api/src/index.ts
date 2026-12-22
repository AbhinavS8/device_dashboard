import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
const app = createApp();

app.listen(config.PORT, (error) => {
  if (error) {
    throw error;
  }
  console.log(`API listening on port ${config.PORT}`);
});
