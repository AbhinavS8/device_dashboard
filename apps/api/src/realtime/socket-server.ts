import type { Server as HttpServer } from "node:http";
import { verifyToken } from "../auth/token.js";
import { parseCookie } from "cookie";
import { Server, Socket, type DefaultEventsMap } from "socket.io";
import type { Logger } from "pino";

type SocketData = { userId: string; expiresAt: number };

type Reply = (result: { ok: true } | { ok: false; error: string }) => void;

type ClientEvents = {
  "device:watch": (payload: unknown, reply?: Reply) => void;
  "device:unwatch": (payload: unknown) => void;
};

// watchDevice(socket, payload, reply):
//   try:
//     check the payload with your schema          bad  → reply DEVICE_NOT_FOUND, return
//     find a device with this id AND this owner   none → reply DEVICE_NOT_FOUND, return
//     socket.join(room for device.id), reply ok
//   catch:
//     log the error, reply INTERNAL_ERROR

async function watchDevice(socket: Socket, payload: unknown, reply: unknown) {
  try {
  } catch (err) {}
}

export function createSocketServer(httpServer: HttpServer, jwtSecret: string, logger: Logger) {
  const io = new Server<ClientEvents, DefaultEventsMap, DefaultEventsMap, SocketData>(httpServer);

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
      void watchDevice(socket, payload, reply);
    });
  });

  return io;
}
