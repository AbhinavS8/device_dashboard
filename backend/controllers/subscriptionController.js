const subscriptionService = require("../services/subscriptionService");
const catchAsync = require("../utils/catchAsync");

const getSubscriptions = catchAsync(async (req, res) => {
  const subscriptions = await subscriptionService.getUserSubscriptions(req.user._id);
  res.status(200).json({
    status: "success",
    results: subscriptions.length,
    data: subscriptions,
  });
});

const addSubscription = catchAsync(async (req, res) => {
  const { topic, description } = req.body;
  const subscription = await subscriptionService.addSubscription(req.user._id, topic, description);
  res.status(201).json({
    status: "success",
    data: subscription,
  });
});

const deleteSubscription = catchAsync(async (req, res) => {
  const { topic } = req.params;
  // Decode URL encoded topic if needed
  const decodedTopic = decodeURIComponent(topic);
  await subscriptionService.removeSubscription(req.user._id, decodedTopic);
  res.status(200).json({
    status: "success",
    message: `Subscription for topic '${decodedTopic}' removed successfully`,
  });
});

module.exports = {
  getSubscriptions,
  addSubscription,
  deleteSubscription,
};
