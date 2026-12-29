import mongoose from "mongoose";

const readingSchema = new mongoose.Schema(
  {
    ts: { type: Date, required: true },
    temperature: { type: Number },
    humidity: { type: Number },
    meta: { deviceId: { type: mongoose.Schema.Types.ObjectId, required: true } },
    receivedAt: { type: Date, required: true },
  },
  {
    timeseries: { timeField: "ts", metaField: "meta", granularity: "seconds" },
    expireAfterSeconds: 7 * 24 * 60 * 60 /* 7 days */,
  },
);

export const Reading = mongoose.model("Reading", readingSchema);
