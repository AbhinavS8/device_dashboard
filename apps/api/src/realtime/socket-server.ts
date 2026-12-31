import type { Server as HttpServer } from "node:http";
import { verifyToken } from "../auth/token.js";
import { parseCookie } from "cookie";
import { Server, type DefaultEventsMap } from "socket.io";

type SocketData = { userId: string };

export function createSocketServer(httpServer: HttpServer, jwtSecret: string) {
  const io = new Server<DefaultEventsMap, DefaultEventsMap, DefaultEventsMap, SocketData>(
    httpServer,
  );

  io.use((socket, next) => {
    const { token } = parseCookie(socket.request.headers.cookie ?? "");

    verifyToken(token ?? "", jwtSecret).then(
      (userId) => {
        socket.data.userId = userId;
        next();
      },
      () => next(new Error("UNAUTHENTICATED")),
    );
  });

  return io;
}
//   create the Socket.IO server on httpServer
//   before each connection (io.use):
//     read the token from the Cookie header
//     verify it
//       valid   → save the user id on socket.data, allow
//       invalid → refuse with an "UNAUTHENTICATED" error
