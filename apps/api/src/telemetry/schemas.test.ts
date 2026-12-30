import { describe, expect, it } from "vitest";
import { readingSchema } from "./schemas.js";

const ts = "2026-12-29T07:00:00Z";

describe("readingSchema", () => {
  it.each([
    ["both values", { ts, temperature: 22.5, humidity: 40 }],
    ["only temperature", { ts, temperature: 22.5 }],
    ["only humidity, at 0", { ts, humidity: 0 }],
    ["the lowest values", { ts, temperature: -100, humidity: 0 }],
    ["the highest values", { ts, temperature: 200, humidity: 100 }],
  ])("accepts %s", (_name, reading) => {
    expect(readingSchema.safeParse(reading).success).toBe(true);
  });

  it.each([
    ["no time", { temperature: 22.5 }],
    ["a time that isn't a date", { ts: "yesterday", temperature: 22.5 }],
    ["no values", { ts }],
    ["misspelled fields", { ts, temp: 22.5 }],
    ["a number sent as text", { ts, temperature: "22.5" }],
    ["null instead of a missing value", { ts, temperature: 22.5, humidity: null }],
    ["temperature too low", { ts, temperature: -101 }],
    ["temperature too high", { ts, temperature: 201 }],
    ["humidity below 0", { ts, humidity: -1 }],
    ["humidity above 100", { ts, humidity: 101 }],
  ])("refuses %s", (_name, reading) => {
    expect(readingSchema.safeParse(reading).success).toBe(false);
  });
});
