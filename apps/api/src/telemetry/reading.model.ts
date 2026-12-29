import mongoose from "mongoose";

const readingSchema = new mongoose.Schema(
  {
    ts: { type: Date, required: true },
    temperature: { type: Number },
    humidity: { type: Number },
  },
  {
    timeseries: { timeField: "ts", metaField: "meta", granularity: "seconds" },
    expireAfterSeconds: 7 * 24 * 60 * 60 /* 7 days */,
  },
);

export const Reading = mongoose.model("Reading", readingSchema);
