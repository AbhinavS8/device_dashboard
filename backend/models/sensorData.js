const mongoose = require("mongoose");

const sensorDataSchema = new mongoose.Schema(
  {
    topic: {
      type: String,
      required: true,
      index: true,
    },
    data: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    versionKey: false,
  }
);

// Compound index for high-performance filtering by topic and timestamp sorting
sensorDataSchema.index({ topic: 1, timestamp: -1 });

const SensorData = mongoose.model("SensorData", sensorDataSchema);


module.exports = SensorData;