import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import mqtt from "mqtt";
import pino from "pino";
import { GenericContainer, type StartedTestContainer, Wait } from "testcontainers";
import { createBrokerAdmin } from "./broker-admin.js";

const ADMIN_PASSWORD = "admin-password";
const logger = pino({ level: "silent" });
// The same settings file that compose.yaml uses, so the tests cover it too.
const BROKER_CONFIG = path.resolve(import.meta.dirname, "../../../../mosquitto/mosquitto.conf");

let broker: StartedTestContainer;
let url: string;
let brokerAdmin: Awaited<ReturnType<typeof createBrokerAdmin>>;
let deviceId: string;

// Starts an empty broker, like on a computer that has never run this project.
async function startBroker() {
  return await new GenericContainer("eclipse-mosquitto:2.1-alpine")
    .withCopyFilesToContainer([
      { source: BROKER_CONFIG, target: "/mosquitto/config/mosquitto.conf" },
    ])
    .withEnvironment({ MOSQUITTO_DYNSEC_PASSWORD: ADMIN_PASSWORD })
    .withExposedPorts(1883)
    .withWaitStrategy(Wait.forLogMessage(/mosquitto version .* running/))
    .start();
}

function urlOf(container: StartedTestContainer) {
  return `mqtt://${container.getHost()}:${container.getMappedPort(1883)}`;
}

beforeAll(async () => {
  broker = await startBroker();
  url = urlOf(broker);
  brokerAdmin = await createBrokerAdmin(url, ADMIN_PASSWORD, logger);
  await brokerAdmin.setUpRoles();
}, 120_000);

afterAll(async () => {
  await broker.stop();
});

beforeEach(() => {
  deviceId = new mongoose.Types.ObjectId().toString();
});

// Tries to log in like a device would. Fails if the broker refuses.
async function logIn(username: string, password: string) {
  const client = await mqtt.connectAsync(url, { username, password, reconnectPeriod: 0 }, false);
  await client.endAsync();
}

describe("setUpRoles", () => {
  it("can run again on a broker that is already set up", async () => {
    await expect(brokerAdmin.setUpRoles()).resolves.toBeUndefined();
  });

  it("creates an api login that may listen to device readings, and nothing else", async () => {
    const api = await mqtt.connectAsync(url, { username: "api", password: ADMIN_PASSWORD });

    const readings = api.subscribeAsync("$share/ingest/devices/+/telemetry");
    await expect(readings).resolves.toBeDefined();
    const everything = api.subscribeAsync("#");
    await expect(everything).rejects.toThrow();

    await api.endAsync();
  });
});

describe("device logins", () => {
  it("creates a login that works with the right password only", async () => {
    await brokerAdmin.createDeviceLogin(deviceId, "right-password");

    await expect(logIn(deviceId, "right-password")).resolves.toBeUndefined();
    await expect(logIn(deviceId, "wrong-password")).rejects.toThrow("Not authorized");
  });

  it("lets the device publish to its own topic, but not to another device's", async () => {
    await brokerAdmin.createDeviceLogin(deviceId, "password");
    // MQTT 5 with qos 1, because only then does the broker tell the sender about a refusal.
    const options = { username: deviceId, password: "password", protocolVersion: 5 } as const;
    const device = await mqtt.connectAsync(url, options);

    const own = device.publishAsync(`devices/${deviceId}/telemetry`, "hi", { qos: 1 });
    await expect(own).resolves.toBeDefined();
    const other = device.publishAsync("devices/someone-else/telemetry", "hi", { qos: 1 });
    await expect(other).rejects.toThrow("Not authorized");

    await device.endAsync();
  });

  it("deletes a login, so the device can no longer connect", async () => {
    await brokerAdmin.createDeviceLogin(deviceId, "password");

    await brokerAdmin.deleteDeviceLogin(deviceId);

    await expect(logIn(deviceId, "password")).rejects.toThrow("Not authorized");
  });

  it("replaces a password, so the old one stops working", async () => {
    await brokerAdmin.createDeviceLogin(deviceId, "old-password");

    await brokerAdmin.replaceDevicePassword(deviceId, "new-password");

    await expect(logIn(deviceId, "new-password")).resolves.toBeUndefined();
    await expect(logIn(deviceId, "old-password")).rejects.toThrow("Not authorized");
  });

  it("creates the login when replacing the password of a device that has none", async () => {
    await brokerAdmin.replaceDevicePassword(deviceId, "new-password");

    await expect(logIn(deviceId, "new-password")).resolves.toBeUndefined();
  });

  it("fails when the broker reports an error", async () => {
    await brokerAdmin.createDeviceLogin(deviceId, "password");

    await expect(brokerAdmin.createDeviceLogin(deviceId, "password")).rejects.toThrow(
      "Client already exists",
    );
  });

  it("keeps the answers apart when two commands are sent at once", async () => {
    await brokerAdmin.createDeviceLogin(deviceId, "password");
    const otherId = new mongoose.Types.ObjectId().toString();

    const results = await Promise.allSettled([
      brokerAdmin.createDeviceLogin(deviceId, "password"), // already exists
      brokerAdmin.createDeviceLogin(otherId, "password"),
    ]);

    expect(results.map((result) => result.status)).toEqual(["rejected", "fulfilled"]);
  });

  it("fails straight away when the broker has gone away", async () => {
    const otherBroker = await startBroker();
    const admin = await createBrokerAdmin(urlOf(otherBroker), ADMIN_PASSWORD, logger);
    await otherBroker.stop();

    await vi.waitFor(() =>
      expect(admin.createDeviceLogin(deviceId, "password")).rejects.toThrow(
        "broker is not connected",
      ),
    );
  });
});
