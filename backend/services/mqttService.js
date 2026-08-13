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

      // Store telemetry reading in MongoDB
      await telemetryService.saveReading(topic, parsed);

      // Lazy import to avoid circular dependency
      const subscriptionService = require("./subscriptionService");
      subscriptionService.updateLastMessageTime(topic).catch(() => {});

      // Broadcast to room subscribed to this topic
      io.to(`topic:${topic}`).emit("sensorUpdate", {
        topic,
        ...parsed,
      });

      logger.debug(`Stored and streamed telemetry data for topic: ${topic}`, { topic });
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
    logger.warn("MQTT client has not been initialized yet.");
    return;
  }

  client.subscribe(topic, (err) => {
    if (err) {
      logger.error(`Failed to subscribe to ${topic}`, { topic, error: err.message });
    } else {
      logger.info(`Subscribed to MQTT topic: ${topic}`, { topic });
    }
  });
}

/**
 * Unsubscribe from an MQTT topic.
 */
function unsubscribe(topic) {
  if (!client) {
    logger.warn("MQTT client has not been initialized yet.");
    return;
  }

  client.unsubscribe(topic, (err) => {
    if (err) {
      logger.error(`Failed to unsubscribe from ${topic}`, { topic, error: err.message });
    } else {
      logger.info(`Unsubscribed from MQTT topic: ${topic}`, { topic });
    }
  });
}

/**
 * Publish message helper.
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
  unsubscribe,
  publish,
};