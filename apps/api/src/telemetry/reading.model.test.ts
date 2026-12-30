import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoDBContainer, type StartedMongoDBContainer } from "@testcontainers/mongodb";
import mongoose from "mongoose";
import { Reading } from "./reading.model.js";

let mongo: StartedMongoDBContainer;

beforeAll(async () => {
  mongo = await new MongoDBContainer("mongo:8").start();
  await mongoose.connect(mongo.getConnectionString(), { directConnection: true });
  await Reading.init();
}, 120_000);

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe("Reading", () => {
  it("is stored in a time-series collection that expires after 7 days", async () => {
    const collections = await mongoose.connection.listCollections();
    const readings = collections.find((collection) => collection.name === "readings");

    expect(readings).toMatchObject({
      type: "timeseries",
      options: {
        expireAfterSeconds: 604_800,
        timeseries: { timeField: "ts", metaField: "meta" },
      },
    });
  });

  it("refuses a reading without a device", async () => {
    const now = new Date();

    await expect(Reading.create({ ts: now, temperature: 22.5, receivedAt: now })).rejects.toThrow(
      "deviceId",
    );
  });
});
