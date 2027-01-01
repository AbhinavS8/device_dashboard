import mqtt from "mqtt";
import type { Logger } from "pino";
import { handleMessage } from "./handle-message.js";
import type { LiveReading } from "../telemetry/schemas.js";

const TOPIC = "$share/ingest/devices/+/telemetry";

export function startIngest(
  mqttUrl: string,
  password: string,
  logger: Logger,
  onReading: (reading: LiveReading) => void,
) {
  const client = mqtt.connect(mqttUrl, { username: "api", password });

  client.on("connect", () => {
    logger.info("connected to mqtt broker");
    client.subscribe(TOPIC, (err) => {
      if (err) logger.error({ err }, "could not subscribe");
    });
  });

  client.on("message", (topic, payload) => {
    void handleMessage(topic, payload, logger, onReading);
  });

  // Without this listener, a connection error would crash the server.
  client.on("error", (err) => logger.error({ err }, "mqtt error"));

  return client;
}
