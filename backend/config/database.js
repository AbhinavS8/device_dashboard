const mongoose = require("mongoose");
const logger = require("../utils/logger");

module.exports = async function databaseConnection() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    logger.info("Connected to MongoDB", { uri: process.env.MONGO_URI });
  } catch (err) {
    logger.error("MongoDB connection error", { error: err.message });
    throw err;
  }
};