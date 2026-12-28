import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import { Device } from "./device.model.js";

let mongo: StartedMongoDBContainer;

beforeAll(async () => {
  mongo = await new MongoDBContainer("mongo:8").start();
  await mongoose.connect(mongo.getConnectionString(), { directConnection: true });
  await Device.init(); // wait for the unique index, or duplicates could slip in
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Device.deleteMany({});
});

describe("device names", () => {
  // The model only stores the owner's ID, so these users don't need to exist.
  const ownerA = new mongoose.Types.ObjectId();
  const ownerB = new mongoose.Types.ObjectId();

  it("rejects the same name twice for one owner", async () => {
    await Device.create({ ownerId: ownerA, name: "Kitchen" });

    await expect(Device.create({ ownerId: ownerA, name: "Kitchen" })).rejects.toMatchObject({
      code: 11000,
    });
  });

  it("allows different owners to use the same name", async () => {
    await Device.create({ ownerId: ownerA, name: "Kitchen" });
    await Device.create({ ownerId: ownerB, name: "Kitchen" });

    expect(await Device.countDocuments()).toBe(2);
  });

  it("allows one owner to have several devices", async () => {
    await Device.create({ ownerId: ownerA, name: "Kitchen" });
    await Device.create({ ownerId: ownerA, name: "Bedroom" });

    expect(await Device.countDocuments()).toBe(2);
  });
});
