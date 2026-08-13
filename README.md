# IoT Device Dashboard

A real-time IoT telemetry dashboard built with Node.js, Express, Socket.IO, React, MongoDB, and Eclipse Mosquitto (MQTT).

## Features

- **MQTT Ingestion**: Receives sensor data from MQTT topics and stores telemetry in MongoDB.
- **Real-Time Socket.IO**: Streams live telemetry updates to connected dashboard clients.
- **Interactive Dashboard**: Dynamically subscribe to topics and visualize sensor data using Recharts line graphs.
- **REST API**: Fetch historical sensor data, active topic lists, message counts, and cleanup data.

## Tech Stack

- **Frontend**: React, Recharts, Socket.IO Client
- **Backend**: Node.js, Express, Mongoose, Socket.IO, MQTT.js
- **Infrastructure**: MongoDB, Eclipse Mosquitto (managed via Docker Compose)

## Project Structure

```
device_dashboard/
├── backend/           # Node.js Express server & Socket.IO bridge
├── frontend/          # React visualization dashboard
├── mosquitto/         # MQTT broker configuration
└── docker-compose.yml # Docker setup for MongoDB and Mosquitto
```

## Quick Start

### Prerequisites

- Node.js (v18+)
- Docker & Docker Compose

### 1. Start Infrastructure

Start MongoDB, Frontend, Backend and Mosquitto MQTT broker:

```bash
docker-compose up -d
```

Frontend will open at `http://localhost:3000`.

