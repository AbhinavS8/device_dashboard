import type { Server as HttpServer } from "node:http";
import { verifyToken } from "../auth/token.js";
import { parseCookie } from "cookie";
import { Server, Socket, type DefaultEventsMap } from "socket.io";
import type { Logger } from "pino";
import { watchSchema } from "./schemas.js";
import { Device } from "../devices/device.model.js";
import type { LiveReading } from "../telemetry/schemas.js";

type SocketData = { userId: string; expiresAt: number };

type Reply = (result: { ok: true } | { ok: false; error: string }) => void;

type ClientEvents = {
  "device:watch": (payload: unknown, reply?: Reply) => void;
  "device:unwatch": (payload: unknown) => void;
};

type AppSocket = Socket<ClientEvents, ServerEvents, DefaultEventsMap, SocketData>;
type ServerEvents = {
  reading: (data: LiveReading) => void;
  "device:status": (data: { deviceId: string; online: boolean }) => void;
};

export const deviceRoom = (deviceId: string) => `device:${deviceId}`;

type AppServer = Server<ClientEvents, ServerEvents, DefaultEventsMap, SocketData>;

export function sendReading(io: AppServer, reading: LiveReading) {
  io.to(deviceRoom(reading.deviceId)).emit("reading", reading);
}

export function sendStatus(io: AppServer, deviceId: string, online: boolean) {
  io.to(deviceRoom(deviceId)).emit("device:status", { deviceId, online });
}

async function watchDevice(socket: AppSocket, payload: unknown, reply: Reply, logger: Logger) {
  try {
    const result = watchSchema.safeParse(payload);
    if (!result.success) {
      reply({ ok: false, error: "DEVICE_NOT_FOUND" });
      return;
    }

    const { deviceId } = result.data;

    const device = await Device.findOne({
      _id: deviceId,
      ownerId: socket.data.userId,
    });

    if (!device) {
      reply({ ok: false, error: "DEVICE_NOT_FOUND" });
      return;
    }

    await socket.join(deviceRoom(device.id));
    reply({ ok: true });
  } catch (err) {
    logger.error({ err }, "could not watch device");
    reply({ ok: false, error: "INTERNAL_ERROR" });
  }
}

async function unwatchDevice(socket: AppSocket, payload: unknown, logger: Logger) {
  try {
    const result = watchSchema.safeParse(payload);
    if (!result.success) {
      return;
    }

    const { deviceId } = result.data;

    await socket.leave(deviceRoom(deviceId));
  } catch (err) {
    logger.error({ err }, "could not unwatch device");
  }
}

export function createSocketServer(httpServer: HttpServer, jwtSecret: string, logger: Logger) {
  const io = new Server<ClientEvents, ServerEvents, DefaultEventsMap, SocketData>(httpServer);

  io.use((socket, next) => {
    const { token } = parseCookie(socket.request.headers.cookie ?? "");

    verifyToken(token ?? "", jwtSecret).then(
      (obj) => {
        socket.data.userId = obj.userId;
        socket.data.expiresAt = obj.expiresAt;
        next();
      },
      () => next(new Error("UNAUTHENTICATED")),
    );
  });

  io.on("connection", (socket) => {
    const timer = setTimeout(() => {
      socket.disconnect();
    }, socket.data.expiresAt - Date.now());

    socket.on("disconnect", () => {
      clearTimeout(timer); // cancels it
    });

    socket.on("device:watch", (payload, reply) => {
      const respond = typeof reply === "function" ? reply : () => {};
      void watchDevice(socket, payload, respond, logger);
    });

    socket.on("device:unwatch", (payload) => {
      void unwatchDevice(socket, payload, logger);
    });
  });

  return io;
}
