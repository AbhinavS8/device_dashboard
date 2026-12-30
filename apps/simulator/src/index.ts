import mqtt from "mqtt";
import { connectToApi } from "./api-client.js";
import { nextValue } from "./readings.js";

const API_URL = process.env.API_URL ?? "http://127.0.0.1:3000";
const MQTT_URL = process.env.MQTT_URL ?? "mqtt://127.0.0.1:1883";
const DEMO_EMAIL = process.env.DEMO_EMAIL ?? "demo@example.com";
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? "demo-password";

// temperature and humidity are the normal values for that room.
const DEVICES = [
  { name: "Living room", temperature: 22, humidity: 45 },
  { name: "Bathroom", temperature: 24, humidity: 70 },
  { name: "Garage", temperature: 12, humidity: 55 },
];

const api = await connectToApi(API_URL, DEMO_EMAIL, DEMO_PASSWORD);

for (const device of DEVICES) {
  const credentials = await api.getCredentials(device.name);

  // One connection per device, because each device has its own login.
  const client = await mqtt.connectAsync(MQTT_URL, credentials);
  client.on("error", (err) => console.error(`${device.name}: ${err.message}`));
  console.log(`${device.name} connected`);

  // Kept outside the timer, so each reading continues from the last one.
  let { temperature, humidity } = device;

  setInterval(() => {
    // A real sensor doesn't save up readings while it's offline, so skip this one.
    if (!client.connected) return;

    temperature = nextValue(temperature, device.temperature, 0.4);
    humidity = nextValue(humidity, device.humidity, 1);

    const reading = {
      ts: new Date().toISOString(),
      temperature: Number(temperature.toFixed(1)),
      humidity: Number(humidity.toFixed(1)),
    };
    client.publish(`devices/${credentials.username}/telemetry`, JSON.stringify(reading));
  }, 1000);
}
