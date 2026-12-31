import type { Server as HttpServer } from "node:http";
import { verifyToken } from "../auth/token.js";
import { parseCookie } from "cookie";
import { Server, type DefaultEventsMap } from "socket.io";

type SocketData = { userId: string; expiresAt: number };

export function createSocketServer(httpServer: HttpServer, jwtSecret: string) {
  const io = new Server<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>(
    httpServer,
  );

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
  });

  return io;
}
