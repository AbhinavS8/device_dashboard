const rateLimit = require("express-rate-limit");
const AppError = require("../utils/AppError");

const windowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000;
const maxRequests = parseInt(process.env.RATE_LIMIT_MAX, 10) || 100;

const apiLimiter = rateLimit({
  windowMs,
  max: maxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, _res, next) => {
    next(new AppError("Too many requests from this IP, please try again later.", 429));
  },
});

module.exports = apiLimiter;
