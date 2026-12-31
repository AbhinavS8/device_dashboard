import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { io as connectClient, type Socket } from "socket.io-client";
import { createToken } from "../auth/token.js";
import { createSocketServer } from "./socket-server.js";

const SECRET = "test-secret-that-is-at-least-32-characters";
const OTHER_SECRET = "a-different-secret-of-at-least-32-characters";
const DAY_MS = 24 * 60 * 60 * 1000;

let httpServer: HttpServer;
let io: ReturnType<typeof createSocketServer>;
let clients: Socket[];

beforeEach(async () => {
  clients = [];
  httpServer = createServer();
  io = createSocketServer(httpServer, SECRET);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
});

afterEach(async () => {
  vi.useRealTimers();
  clients.forEach((client) => client.disconnect());
  await io.close(); // also closes the HTTP server
});

function connect(cookie?: string) {
  const { port } = httpServer.address() as AddressInfo;
  const client = connectClient(`http://localhost:${port}`, {
    extraHeaders: cookie ? { cookie } : {},
    forceNew: true,
    reconnection: false,
  });
  clients.push(client);
  return client;
}

// Waits for one event and gives back its first argument.
function next(client: Socket, event: string) {
  return new Promise<unknown>((resolve) => client.once(event, resolve));
}

// A token made almost a day ago, so it runs out one to two seconds from now.
async function createExpiringToken() {
  vi.useFakeTimers({ now: Date.now() - DAY_MS + 2000, toFake: ["Date"] });
  const token = await createToken("user-123", SECRET);
  vi.useRealTimers();
  return token;
}

describe("connecting", () => {
  it("lets a logged-in user in and remembers who they are", async () => {
    const client = connect(`theme=dark; token=${await createToken("user-123", SECRET)}`);
    await next(client, "connect");

    const [socket] = await io.fetchSockets();
    expect(socket?.data.userId).toBe("user-123");
  });

  it("refuses a connection without a cookie", async () => {
    const error = await next(connect(), "connect_error");

    expect(error).toMatchObject({ message: "UNAUTHENTICATED" });
  });

  it("refuses a token signed with a different secret", async () => {
    const token = await createToken("user-123", OTHER_SECRET);
    const error = await next(connect(`token=${token}`), "connect_error");

    expect(error).toMatchObject({ message: "UNAUTHENTICATED" });
  });
});

describe("staying connected", () => {
  it("keeps the socket open while the token is valid", async () => {
    const client = connect(`token=${await createToken("user-123", SECRET)}`);
    await next(client, "connect");

    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(client.connected).toBe(true);
  });

  it("closes the socket when the token expires", async () => {
    const client = connect(`token=${await createExpiringToken()}`);
    await next(client, "connect");
    const connectedAt = Date.now();

    expect(await next(client, "disconnect")).toBe("io server disconnect");
    expect(Date.now() - connectedAt).toBeGreaterThan(500);
  });
});
