# Device Dashboard v2 — Architecture

> Status: design agreed, implementation not started. This document describes the target system for the v2 rewrite.

## 1. Overview

Device Dashboard is a real-time IoT telemetry platform. Users register their sensor devices, each device publishes readings over MQTT, and the dashboard shows live and historical charts per device. v2 is a ground-up rewrite of v1 focused on security, testability, and a clear architecture.

## 2. Requirements

### Functional

1. Users can register, log in and log out.
2. Users can register devices, list and filter them (by name and online/offline status), rename them, and delete them. Registering a device issues MQTT credentials, shown once; credentials can be rotated.
3. Users see a live chart per device that updates within ~1 s of a reading arriving.
4. Users can view history for any time range within the retention window, with min / avg / max per time bucket.
5. Each user has a home dashboard of widgets (device + metrics + chart type + default range) that they can add, remove and customize.
6. Readings older than 7 days are deleted automatically.
7. `docker compose up` starts the full system, including a device simulator, so the demo works immediately.

### Non-functional

- **Security:** every API route and socket connection requires authentication; every device authenticates to the broker with its own credentials and may only publish to its own topics.
- **Validation:** all input is validated at the boundary (HTTP bodies/queries and MQTT payloads).
- **Quality:** automated tests; CI must pass before merging.
- **Operability:** health checks and structured (JSON) logs.
- **Scale target:** ~20 devices × 1 message/s. The design leaves seams for higher scale (see §9).

### Out of scope (for now)

Alerts/notifications, organizations/teams, multiple device types, user-defined reading fields, mobile app.

## 3. Components

```mermaid
flowchart LR
    subgraph Devices
        D[Physical device]
        S[Simulator]
    end
    subgraph Docker network
        B[(Mosquitto<br/>Dynamic Security)]
        N[nginx]
        A[API service<br/>Node + TypeScript]
        M[(MongoDB)]
    end
    U[Browser<br/>React + Vite]

    D -- MQTT, per-device credentials --> B
    S -- MQTT --> B
    B -- "$share/ingest/devices/+/telemetry" --> A
    A -- admin commands --> B
    U -- "HTTPS /api, WSS /socket.io" --> N
    N -- static files --> U
    N -- reverse proxy --> A
    A <--> M
```

| Component       | Responsibility                                                                                                             |
| --------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Mosquitto**   | MQTT broker. Dynamic Security plugin stores device clients and ACLs; each device may only publish to `devices/<its id>/#`. |
| **API service** | One Node.js process (modular monolith) with modules: `auth`, `devices`, `ingest`, `telemetry`, `realtime`, `dashboards`.   |
| **MongoDB**     | Users, devices, dashboards, and a time-series collection for readings.                                                     |
| **nginx**       | Serves the built frontend and reverse-proxies `/api` and `/socket.io` to the API, so the browser sees a single origin.     |
| **Web app**     | React + Vite SPA: Login, Dashboard, Devices, Device detail.                                                                |
| **Simulator**   | Container that publishes realistic readings for a few demo devices; rate is configurable for load testing.                 |

### Tech stack

TypeScript everywhere (npm workspaces: `apps/api`, `apps/web`, `packages/shared`), Node 24 LTS, Express 5, Socket.IO, MQTT.js, zod, pino, React, Vite, TanStack Query, Vitest, Supertest, Testcontainers, Playwright, Docker Compose, GitHub Actions.

## 4. Main flows

### 4.1 Ingest

```mermaid
sequenceDiagram
    participant Dev as Device
    participant B as Mosquitto
    participant A as API (ingest)
    participant M as MongoDB
    participant R as API (realtime)
    Dev->>B: PUBLISH devices/{id}/telemetry
    B->>B: authenticate + check ACL
    B->>A: deliver (shared subscription)
    A->>A: validate payload (zod)
    A->>M: insert reading (batched), update device.lastSeenAt/lastReading
    A->>R: emit internal "reading" event
    R-->>Browser: "reading" to room device:{id}
```

The API holds a single wildcard subscription; it never subscribes per user. Invalid payloads are logged and dropped.

### 4.2 Live view

1. Browser connects to Socket.IO; the auth cookie is verified during the handshake.
2. Browser sends `device:watch { deviceId }`; the server checks `canAccess(user, device)` and joins room `device:<id>`.
3. New readings are appended to the chart client-side (no re-fetch).

### 4.3 History

`GET /api/v1/devices/:id/readings?from&to&metrics&bucket=auto` → the server picks a bucket size from the range, runs a MongoDB aggregation grouped by time bucket, and returns `{ t, count, <metric>: { min, avg, max } }` per bucket.

### 4.4 Register a device

1. `POST /api/v1/devices` creates the device document.
2. The API creates a broker client and ACL via Dynamic Security admin commands.
3. The response contains the generated secret, shown once.

### 4.5 Keeping devices and broker logins in step

Devices live in MongoDB and broker clients live in Mosquitto, so a failure between the two steps can leave them out of step. MongoDB is authoritative, and both kinds of leftover are harmless:

- **A device without a login** (creating the login failed, and so did the undo) can't connect. Rotating its credentials creates the login.
- **A login without a device** (the broker was down when the device was deleted) can still connect, but ingest drops its messages because the device is unknown. See §9.

### 4.6 Device online/offline

A device is online if it sent a valid reading in the last 60 seconds. The API keeps one timer per device in memory and restarts it with every reading. The first reading sends `device:status` with `online: true` to the device's room, and a timer that runs out sends `online: false`. At startup, the timers are rebuilt from `lastSeenAt`. An MQTT Last Will was considered, but it misses a device that stays connected and stops sending.

## 5. Data model

Design rule: model for the queries the app runs.

### `users`

| Field                    | Notes                              |
| ------------------------ | ---------------------------------- |
| `email`                  | unique, lowercased; used for login |
| `passwordHash`           | never the raw password             |
| `displayName`            |                                    |
| `createdAt`, `updatedAt` |                                    |

### `devices`

| Field                    | Notes                                                           |
| ------------------------ | --------------------------------------------------------------- |
| `ownerId`                | indexed; all access checks go through `canAccess(user, device)` |
| `name`                   | unique per owner: index `{ ownerId: 1, name: 1 }`               |
| `type`                   | `"env-sensor"`; payload schema per type lives in code           |
| `location`               | optional, editable metadata (not part of the topic)             |
| `lastSeenAt`             | online = seen within the last 60 s (derived, not stored)        |
| `lastReading`            | denormalized `{ temperature, humidity }` for the device list    |
| `createdAt`, `updatedAt` |                                                                 |

MQTT topics are derived from the ID and not stored.

### `readings` (time-series collection)

| Field                     | Notes                                                                  |
| ------------------------- | ---------------------------------------------------------------------- |
| `ts`                      | time field; the device-reported timestamp                              |
| `meta.deviceId`           | meta field; readings are bucketed per device                           |
| `temperature`, `humidity` | numeric metrics for `env-sensor`; one may be missing if a sensor fails |
| `receivedAt`              | server receive time, kept for debugging                                |

`expireAfterSeconds: 604800` (7 days). Deleting a device deletes its readings immediately.

### `dashboards`

| Field       | Notes                                                     |
| ----------- | --------------------------------------------------------- |
| `ownerId`   | one dashboard per user for now                            |
| `widgets[]` | embedded: `{ id, deviceId, metrics[], chartType, range }` |

Widgets are embedded (small, bounded, always loaded with the dashboard); readings are a separate collection (unbounded).

## 6. MQTT topics

| Topic                    | Direction       | Payload                                                       |
| ------------------------ | --------------- | ------------------------------------------------------------- |
| `devices/<id>/telemetry` | device → broker | `{ "ts": "<ISO 8601>", "temperature": 22.5, "humidity": 40 }` |

Topics contain only immutable identifiers. Grouping such as location is stored as metadata in the database.

## 7. API

All routes are under `/api/v1`, use JSON, and require authentication except register, login and health. Authentication uses a JWT in an `httpOnly`, `Secure`, `SameSite=Strict` cookie.

| Method & path                                      | Success                         | Errors                                                 |
| -------------------------------------------------- | ------------------------------- | ------------------------------------------------------ |
| `POST /auth/register`                              | 201                             | 400, 409                                               |
| `POST /auth/login`                                 | 200                             | 401 (same message for unknown email or wrong password) |
| `POST /auth/logout`                                | 204                             |                                                        |
| `GET /auth/me`                                     | 200                             | 401                                                    |
| `GET /devices?search&status&page&limit`            | 200 `{ data, pagination }`      | 400                                                    |
| `POST /devices`                                    | 201 device + credentials (once) | 400, 409                                               |
| `GET /devices/:id`                                 | 200                             | 404                                                    |
| `PATCH /devices/:id`                               | 200                             | 400, 404, 409                                          |
| `DELETE /devices/:id`                              | 204                             | 404                                                    |
| `POST /devices/:id/credentials/rotate`             | 200 new secret                  | 404                                                    |
| `GET /devices/:id/readings?from&to&metrics&bucket` | 200                             | 400 (bad range / > 7 days), 404                        |
| `GET /dashboard`                                   | 200                             |                                                        |
| `PUT /dashboard`                                   | 200                             | 400, 404 (widget references a device you don't own)    |
| `GET /health/live`, `GET /health/ready`            | 200 / 503                       | (unversioned, no auth)                                 |

- **Not-owned resources return 404, not 403**, so a user cannot discover which IDs exist.
- **Error shape** (everywhere): `{ "error": { "code": "DEVICE_NOT_FOUND", "message": "…", "details": [] } }`.

### Socket.IO events

| Event            | Direction       | Payload                                                |
| ---------------- | --------------- | ------------------------------------------------------ |
| `device:watch`   | client → server | `{ deviceId }`, acknowledged with `{ ok }` or an error |
| `device:unwatch` | client → server | `{ deviceId }`                                         |
| `reading`        | server → client | `{ deviceId, ts, temperature, humidity }`              |
| `device:status`  | server → client | `{ deviceId, online }`                                 |

## 8. Testing strategy

- **Unit:** pure logic (bucket-size selection, payload validation). Good candidates for TDD.
- **Integration (backbone):** Supertest against `createApp()`, with real MongoDB and Mosquitto started by Testcontainers. Every row of the API table gets a success test plus one test per error code.
- **Frontend:** Vitest + Testing Library, with MSW mocking the API; test user-visible behavior.
- **E2E:** a few Playwright tests of the main path (login → register device → see chart).
- **Rule:** test behavior through public interfaces; every bug fix starts with a failing regression test.

## 9. Known limitations

- **Device clocks are trusted.** Readings use the device-reported timestamp. A device with a wrong clock (e.g. 1970 after a power loss) produces readings that expire immediately or distort charts. Future fix: accept device time only within the retention window and up to ~1 minute in the future; otherwise fall back to `receivedAt`.
- **Dashboard edits are last-write-wins.** `PUT /dashboard` replaces the whole document; concurrent edits in two tabs overwrite each other.
- **Orphaned broker logins stay.** If the broker is down when a device is deleted, its login remains. Future fix: on startup, compare the broker's clients with the devices in MongoDB and delete the ones without a device.
- **Single API instance.** See §10 for what changes with multiple instances.

## 10. Scaling beyond (~1,000 msg/s)

Seams built in from day one: batched writes, a shared-subscription topic name, and the ingest module behind a clean interface. At higher load:

1. **Batch inserts** (e.g. every 200 ms or 500 messages); trade-off: latency vs. per-message overhead.
2. **Run multiple API instances:** MQTT 5 shared subscriptions split messages between them, and the Socket.IO Redis adapter broadcasts across instances.
3. **Backpressure:** a durable buffer (Redis Streams / NATS JetStream / Kafka) between broker and ingest workers; ingest becomes its own service.
4. **Pre-aggregated rollups** (1 min / 1 h) for long time ranges; tiered retention.
5. **Server-side throttling** of live updates to the browser (e.g. one batch every 250–500 ms).
6. **Purpose-built time-series storage** (TimescaleDB, ClickHouse) if MongoDB becomes the bottleneck.
7. **Metrics** (messages/s, ingest lag, queue depth, p95 latency), plus a load test with the simulator to measure real limits.

## 11. Decisions

| ADR  | Decision                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------- |
| 0001 | Modular monolith instead of microservices                                                         |
| 0002 | Mosquitto Dynamic Security for device credentials; leftovers are repaired by rotating credentials |

## 12. Roadmap

| Phase                        | Scope                                                          |
| ---------------------------- | -------------------------------------------------------------- |
| 0. Skeleton                  | pnpm workspaces, TypeScript, ESLint, Prettier, CI              |
| 1. API core                  | config, errors, logging, health checks                         |
| 2. Auth                      | register, login, logout, `/auth/me`, auth middleware           |
| 3. Devices                   | create, list, search, rename and delete, with ownership checks |
| 4. MQTT ingestion            | broker, credentials per device, stored readings, simulator     |
| 5. Live updates              | Socket.IO with one room per device                             |
| 6. History and dashboard API | readings over a time range, saved widgets, OpenAPI docs        |
| 7. Frontend                  | React app; may be split into smaller phases                    |
| 8. Polish                    | Dockerfiles, health checks in Compose, README, demo GIF        |

MQTT credentials arrive in phase 4, so until then `POST /devices` returns the device without them. The online/offline filter (`GET /devices?status=`) and the `online` field are also part of phase 4, because nothing sets `lastSeenAt` before readings arrive.

## 13. Development workflow

One branch per phase (`phase-0-setup`, …) → pull request into `v2` → CI must pass → merge. When the rewrite is complete, `v2` is merged into `main`. Commits follow Conventional Commits.
