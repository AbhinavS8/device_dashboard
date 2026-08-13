const express = require("express");
const subscriptionController = require("../controllers/subscriptionController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect);

router.route("/subscriptions")
  .get(subscriptionController.getSubscriptions)
  .post(subscriptionController.addSubscription);

router.delete("/subscriptions/:topic", subscriptionController.deleteSubscription);

module.exports = router;
