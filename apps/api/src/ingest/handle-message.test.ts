import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import pino from "pino";
import { Device } from "../devices/device.model.js";
import { Reading } from "../telemetry/reading.model.js";
import { handleMessage } from "./handle-message.js";

const logger = pino({ level: "silent" });
const ts = "2026-12-29T07:00:00Z";
const onReading = vi.fn();

let mongo: StartedMongoDBContainer;
let deviceId: string;

beforeAll(async () => {
  mongo = await new MongoDBContainer("mongo:8").start();
  await mongoose.connect(mongo.getConnectionString(), { directConnection: true });
  await Device.init();
  await Reading.init(); // or MongoDB would create an ordinary collection
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

afterEach(() => {
  vi.restoreAllMocks(); // put the real functions back
  onReading.mockReset();
});

// Every test starts with one device that has never sent anything, and no readings.
beforeEach(async () => {
  await Reading.deleteMany({});
  await Device.deleteMany({});
  const device = await Device.create({ ownerId: new mongoose.Types.ObjectId(), name: "Kitchen" });
  deviceId = device.id;
});

// Pretends to be the broker delivering one message.
function send(topic: string, text: string) {
  return handleMessage(topic, Buffer.from(text), logger, onReading);
}

// A refused message leaves no reading behind, tells nobody, and doesn't make the device look online.
async function expectNothingSaved() {
  expect(await Reading.countDocuments()).toBe(0);
  expect(onReading).not.toHaveBeenCalled();
  const device = await Device.findById(deviceId);
  expect(device?.lastSeenAt).toBeUndefined();
}

describe("handleMessage", () => {
  it("saves a valid reading and marks the device as seen", async () => {
    await send(
      `devices/${deviceId}/telemetry`,
      JSON.stringify({ ts, temperature: 22.5, humidity: 40 }),
    );

    const readings = await Reading.find();
    expect(readings).toHaveLength(1);
    expect(readings[0]).toMatchObject({ ts: new Date(ts), temperature: 22.5, humidity: 40 });
    expect(readings[0]?.meta?.deviceId.toString()).toBe(deviceId);

    const device = await Device.findById(deviceId);
    expect(device?.lastSeenAt).toBeInstanceOf(Date);
  });

  it("passes the reading on once it is saved", async () => {
    await send(`devices/${deviceId}/telemetry`, JSON.stringify({ ts, temperature: 22.5 }));

    expect(onReading).toHaveBeenCalledExactlyOnceWith({ deviceId, ts, temperature: 22.5 });
  });

  it("drops a message that isn't JSON", async () => {
    await send(`devices/${deviceId}/telemetry`, "not json");

    await expectNothingSaved();
  });

  it("drops a reading that breaks the schema", async () => {
    await send(`devices/${deviceId}/telemetry`, JSON.stringify({ ts, temperature: 9000 }));

    await expectNothingSaved();
  });

  it("drops a message whose topic has no valid device ID", async () => {
    await send("devices/kitchen/telemetry", JSON.stringify({ ts, temperature: 22.5 }));

    await expectNothingSaved();
  });

  it("drops a reading from a device that doesn't exist", async () => {
    const unknownId = new mongoose.Types.ObjectId().toString();

    await send(`devices/${unknownId}/telemetry`, JSON.stringify({ ts, temperature: 22.5 }));

    await expectNothingSaved();
  });

  it("uses the server's time for lastSeenAt, not the device's", async () => {
    const before = Date.now();
    const wrongClock = "2020-01-01T00:00:00Z";

    await send(
      `devices/${deviceId}/telemetry`,
      JSON.stringify({ ts: wrongClock, temperature: 22.5 }),
    );

    const device = await Device.findById(deviceId);
    expect(device?.lastSeenAt?.getTime()).toBeGreaterThanOrEqual(before);
  });

  it("logs an error instead of throwing when the database fails", async () => {
    const create = vi.spyOn(Reading, "create").mockRejectedValueOnce(new Error("db down"));
    const logError = vi.spyOn(logger, "error");

    // If handleMessage let the error out, this line would throw and fail the test.
    await send(`devices/${deviceId}/telemetry`, JSON.stringify({ ts, temperature: 22.5 }));

    expect(create).toHaveBeenCalledOnce();
    expect(logError).toHaveBeenCalledOnce();
    // The live chart must not show a reading that was never saved.
    expect(onReading).not.toHaveBeenCalled();
  });
});
