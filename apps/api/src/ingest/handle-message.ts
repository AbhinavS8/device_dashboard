import type { Logger } from "pino";
import { readingSchema, type LiveReading } from "../telemetry/schemas.js";
import mongoose from "mongoose";
import { Device } from "../devices/device.model.js";
import { Reading } from "../telemetry/reading.model.js";

export async function handleMessage(
  topic: string,
  payload: Buffer,
  logger: Logger,
  onReading: (reading: LiveReading) => void,
) {
  // 1. get the device ID from the topic, and check that it's a valid ID
  const deviceId = topic.split("/")[1];

  if (!deviceId || !mongoose.isValidObjectId(deviceId)) {
    logger.warn({ topic }, "dropped message: invalid device id");
    return;
  }

  let data: unknown;
  try {
    data = JSON.parse(payload.toString());
  } catch {
    logger.warn({ topic }, "dropped message: invalid payload");
    return;
  }

  const result = readingSchema.safeParse(data);
  if (!result.success) {
    logger.warn({ topic, issues: result.error.issues }, "dropped message: invalid reading");
    return;
  }

  const reading = result.data;
  const now = new Date();

  // update lastSeenAt on that device, save reading
  try {
    const device = await Device.findByIdAndUpdate(deviceId, { lastSeenAt: now });
    if (!device) {
      logger.warn({ topic }, "dropped message: unknown device");
      return;
    }

    await Reading.create({ ...reading, meta: { deviceId }, receivedAt: now });

    onReading({ ...reading, deviceId: device.id });
  } catch (err) {
    logger.error({ err, topic }, "could not save reading");
  }
}
