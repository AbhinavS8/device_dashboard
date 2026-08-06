// services/mqttService.js

const mqtt = require("mqtt");
const telemetryService = require("./telemetryService");
const logger = require("../utils/logger");

let client;

/**
 * Connect to the MQTT broker and register callbacks.
 */
function initialize(io) {
  client = mqtt.connect(process.env.MQTT_URL);

  client.on("connect", () => {
    logger.info("Connected to MQTT broker", { brokerUrl: process.env.MQTT_URL });
  });

  client.on("error", (err) => {
    logger.error("MQTT Error", { error: err.message });
  });

  client.on("close", () => {
    logger.warn("Disconnected from MQTT broker");
  });

  client.on("message", async (topic, message) => {
    try {
      const parsed = JSON.parse(message.toString());

      // Store in MongoDB
      await telemetryService.saveReading(topic, parsed);

      // Broadcast to all connected clients
      io.emit("sensorUpdate", {
        topic,
        ...parsed,
      });

      logger.debug(`Stored data for topic: ${topic}`, { topic });
    } catch (err) {
      logger.error("Failed to process MQTT message", { topic, error: err.message });
    }
  });
}

/**
 * Subscribe to an MQTT topic.
 */
function subscribe(topic) {
  if (!client) {
    throw new Error("MQTT client has not been initialized.");
  }

  client.subscribe(topic, (err) => {
    if (err) {
      logger.error(`Failed to subscribe to ${topic}`, { topic, error: err.message });
    } else {
      logger.info(`Subscribed to ${topic}`, { topic });
    }
  });
}

/**
 * Optional helper if you later add device commands.
 */
function publish(topic, message) {
  if (!client) {
    throw new Error("MQTT client has not been initialized.");
  }

  client.publish(topic, message);
}

module.exports = {
  initialize,
  subscribe,
  publish,
};