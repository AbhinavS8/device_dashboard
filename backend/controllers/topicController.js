const telemetryService = require("../services/telemetryService");
const catchAsync = require("../utils/catchAsync");

// API endpoint to query telemetry with filters, pagination, and date range
module.exports.queryTelemetry = catchAsync(async (req, res) => {
  const result = await telemetryService.queryTelemetry(req.query);
  res.status(200).json({
    status: "success",
    ...result,
  });
});

// API endpoint to get data for a topic
module.exports.getTopicHistory = catchAsync(async (req, res) => {
  const { topic, limit } = req.validated;
  const data = await telemetryService.getTopicHistory(topic, limit);
  res.json(data);
});

// API endpoint to get all available topics
module.exports.getTopics = catchAsync(async (req, res) => {
  const topics = await telemetryService.getTopics();
  res.json(topics);
});

// API endpoint to get sensor data count for a topic
module.exports.getTopicCount = catchAsync(async (req, res) => {
  const topic = req.params.topic;
  const count = await telemetryService.getTopicCount(topic);
  res.json({ topic, count });
});

// API endpoint to delete old data (optional cleanup)
module.exports.cleanupTopic = catchAsync(async (req, res) => {
  const topic = req.params.topic;
  const keepLast = parseInt(req.query.keep) || 1000;
  const result = await telemetryService.cleanupTopic(topic, keepLast);
  res.json(result);
});