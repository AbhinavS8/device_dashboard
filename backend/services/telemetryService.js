const SensorData = require("../models/sensorData");

async function saveReading(topic, data) {
  return SensorData.create({ topic, data });
}

async function getTopicHistory(topic, limit) {
  const data = await SensorData
    .find({ topic })
    .sort({ timestamp: -1 })
    .limit(limit);

  return data.reverse();
}

async function queryTelemetry({ topic, search, from, to, page = 1, limit = 50, sort = "desc" }) {
  const query = {};

  if (topic) {
    query.topic = topic;
  } else if (search) {
    query.topic = { $regex: search, $options: "i" };
  }

  if (from || to) {
    query.timestamp = {};
    if (from) query.timestamp.$gte = new Date(from);
    if (to) query.timestamp.$lte = new Date(to);
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(500, Math.max(1, parseInt(limit, 10) || 50));
  const skip = (pageNum - 1) * limitNum;
  const sortDirection = sort === "asc" ? 1 : -1;

  const [data, total] = await Promise.all([
    SensorData.find(query)
      .sort({ timestamp: sortDirection })
      .skip(skip)
      .limit(limitNum),
    SensorData.countDocuments(query),
  ]);

  const totalPages = Math.ceil(total / limitNum) || 1;

  return {
    data,
    pagination: {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages,
    },
  };
}

async function getTopics() {
  return SensorData.distinct("topic");
}

async function getTopicCount(topic) {
  return SensorData.countDocuments({ topic });
}

async function cleanupTopic(topic, keepLast) {
  const totalCount = await SensorData.countDocuments({ topic });
  if (totalCount > keepLast) {
    const toDelete = totalCount - keepLast;
    const oldestRecords = await SensorData.find({ topic })
      .sort({ timestamp: 1 })
      .limit(toDelete)
      .select("_id");
    
    const idsToDelete = oldestRecords.map(record => record._id);
    await SensorData.deleteMany({ _id: { $in: idsToDelete } });
    
    return { deleted: toDelete, remaining: keepLast };
  } else {
    return { deleted: 0, remaining: totalCount };
  }
}

module.exports = {
  saveReading,
  getTopicHistory,
  queryTelemetry,
  getTopics,
  getTopicCount,
  cleanupTopic,
};