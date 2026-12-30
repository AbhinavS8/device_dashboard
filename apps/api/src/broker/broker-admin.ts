import { randomUUID } from "node:crypto";
import mqtt from "mqtt";
import type { Logger } from "pino";

const COMMANDS = "$CONTROL/dynamic-security/v1";
const ANSWERS = `${COMMANDS}/response`;
const TIMEOUT_MS = 5000;

type Answer = { correlationData?: string; error?: string };

export async function createBrokerAdmin(mqttUrl: string, password: string, logger: Logger) {
  const client = await mqtt.connectAsync(mqttUrl, { username: "admin", password }, false);
  const waiting = new Map<string, (answer: Answer) => void>();

  // client.on("connect", () => client.subscribe(ANSWERS));

  client.on("error", (err) => logger.error({ err }, "broker admin error"));

  client.on("message", (_topic, payload) => {
    const { responses } = JSON.parse(payload.toString()) as { responses: Answer[] };
    for (const answer of responses) {
      waiting.get(answer.correlationData ?? "")?.(answer);
    }
  });

  function sendCommand(command: { command: string; [key: string]: unknown }) {
    return new Promise<void>((resolve, reject) => {
      if (!client.connected) {
        reject(new Error("broker is not connected"));
        return;
      }

      const id = randomUUID();
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(new Error(`broker did not answer ${command.command}`));
      }, TIMEOUT_MS);

      waiting.set(id, (answer) => {
        clearTimeout(timer);
        waiting.delete(id);
        if (answer.error) reject(new Error(answer.error));
        else resolve();
      });

      client.publish(COMMANDS, JSON.stringify({ commands: [{ ...command, correlationData: id }] }));
    });
  }

  await client.subscribeAsync(ANSWERS);

  // Like sendCommand, but it's fine if the thing is already there from an earlier start.
  async function createIfMissing(command: { command: string; [key: string]: unknown }) {
    try {
      await sendCommand(command);
    } catch (err) {
      if (!(err instanceof Error && err.message.endsWith("already exists"))) throw err;
    }
  }
  const createDeviceLogin = (deviceId: string, devicePassword: string) =>
    sendCommand({
      command: "createClient",
      username: deviceId,
      password: devicePassword,
      roles: [{ rolename: "device" }],
    });

  return {
    createDeviceLogin,

    replaceDevicePassword: async (deviceId: string, devicePassword: string) => {
      try {
        await sendCommand({
          command: "setClientPassword",
          username: deviceId,
          password: devicePassword,
        });
      } catch (err) {
        if (!(err instanceof Error && err.message === "Client not found")) throw err;
        await createDeviceLogin(deviceId, devicePassword);
      }
    },
    deleteDeviceLogin: (deviceId: string) =>
      sendCommand({
        command: "deleteClient",
        username: deviceId,
        roles: [{ rolename: "device" }],
      }),

    setUpRoles: async () => {
      await createIfMissing({
        command: "createRole",
        rolename: "device",
        acls: [{ acltype: "publishClientSend", topic: "devices/%u/telemetry", allow: true }],
      });
      await createIfMissing({
        command: "createRole",
        rolename: "ingest",
        acls: [
          { acltype: "subscribeLiteral", topic: "$share/ingest/devices/+/telemetry", allow: true },
        ],
      });
      await createIfMissing({
        command: "createClient",
        username: "api",
        password,
        roles: [{ rolename: "ingest" }],
      });
    },
  };
}

export type DeviceLogins = Pick<
  Awaited<ReturnType<typeof createBrokerAdmin>>,
  "createDeviceLogin" | "deleteDeviceLogin" | "replaceDevicePassword"
>;
