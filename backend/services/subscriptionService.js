const Subscription = require("../models/subscription");
const mqttService = require("./mqttService");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");

/**
 * Get all active subscriptions for a specific user
 */
async function getUserSubscriptions(userId) {
  return Subscription.find({ user: userId, active: true }).sort({ createdAt: -1 });
}

/**
 * Add a topic subscription for a user
 */
async function addSubscription(userId, topic, description = "") {
  if (!topic || typeof topic !== "string" || !topic.trim()) {
    throw new AppError("A valid topic string is required", 400);
  }

  const cleanTopic = topic.trim();

  let subscription;
  try {
    subscription = await Subscription.create({
      user: userId,
      topic: cleanTopic,
      description,
      active: true,
    });
  } catch (err) {
    if (err.code === 11000) {
      throw new AppError(`You are already subscribed to topic: ${cleanTopic}`, 400);
    }
    throw err;
  }

  // Subscribe at MQTT broker level
  mqttService.subscribe(cleanTopic);

  return subscription;
}

/**
 * Remove a topic subscription for a user
 */
async function removeSubscription(userId, topic) {
  const cleanTopic = topic.trim();

  const deleted = await Subscription.findOneAndDelete({ user: userId, topic: cleanTopic });

  if (!deleted) {
    throw new AppError(`Subscription to topic '${cleanTopic}' not found`, 404);
  }

  // Check if any other users still subscribe to this topic
  const remainingCount = await Subscription.countDocuments({ topic: cleanTopic, active: true });
  if (remainingCount === 0) {
    logger.info(`No remaining subscribers for topic '${cleanTopic}', unsubscribing from MQTT broker`);
    mqttService.unsubscribe(cleanTopic);
  }

  return deleted;
}

/**
 * Server boot helper: Initialize MQTT subscriptions for all unique topics saved in database
 */
async function initSubscriptions() {
  try {
    const activeTopics = await Subscription.distinct("topic", { active: true });
    logger.info(`Found ${activeTopics.length} active topics to auto-resubscribe on boot`, { activeTopics });

    for (const topic of activeTopics) {
      mqttService.subscribe(topic);
    }
  } catch (err) {
    logger.error("Failed to initialize saved subscriptions on boot", { error: err.message });
  }
}

/**
 * Update lastMessageAt timestamp for all subscriptions matching topic
 */
async function updateLastMessageTime(topic) {
  await Subscription.updateMany({ topic }, { lastMessageAt: new Date() });
}

module.exports = {
  getUserSubscriptions,
  addSubscription,
  removeSubscription,
  initSubscriptions,
  updateLastMessageTime,
};
