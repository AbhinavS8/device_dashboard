import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { Device } from "../devices/device.model.js";
import { ONLINE_WINDOW_MS } from "../devices/online.js";
import { resumeOnlineDevices } from "./online-tracker.js";

let mongo: StartedMongoDBContainer;

beforeAll(async () => {
  mongo = await new MongoDBContainer("mongo:8").start();
  await mongoose.connect(mongo.getConnectionString(), { directConnection: true });
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

it("resumes only the devices that were online, whoever owns them", async () => {
  const create = (name: string, lastSeenAt?: Date) =>
    Device.create({ ownerId: new mongoose.Types.ObjectId(), name, lastSeenAt });
  const justNow = new Date(Date.now() - ONLINE_WINDOW_MS / 2);
  const kitchen = await create("Kitchen", justNow);
  const garage = await create("Garage", justNow);
  await create("Attic", new Date(Date.now() - 2 * ONLINE_WINDOW_MS));
  await create("Never used");

  const tracker = { seen: vi.fn(), resume: vi.fn() };
  await resumeOnlineDevices(tracker);

  expect(tracker.resume).toHaveBeenCalledTimes(2);
  expect(tracker.resume).toHaveBeenCalledWith(kitchen.id, justNow);
  expect(tracker.resume).toHaveBeenCalledWith(garage.id, justNow);
});
