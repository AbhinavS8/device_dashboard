const express = require("express");

const topicController = require("../controllers/topicController");
const validateTelemetryRequest = require("../middleware/validateTelemetryRequest");

const router = express.Router();

router.get("/telemetry", topicController.queryTelemetry);

router.get(
  "/topic/:topic",
  validateTelemetryRequest,
  topicController.getTopicHistory
);

router.get(
  "/topics",
  topicController.getTopics
);

router.get(
  "/topic/:topic/count",
  topicController.getTopicCount
);

router.delete(
  "/topic/:topic/cleanup",
  topicController.cleanupTopic
);

module.exports = router;