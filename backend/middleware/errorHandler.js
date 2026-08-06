const logger = require("../utils/logger");

module.exports = function errorHandler(err, req, res, _next) {
  err.statusCode = err.statusCode || 500;
  err.status = err.status || "error";

  logger.error(err.message || "Unhandled operational error", {
    statusCode: err.statusCode,
    url: req.originalUrl,
    method: req.method,
    stack: err.stack,
  });

  if (process.env.NODE_ENV === "development") {
    return res.status(err.statusCode).json({
      status: err.status,
      error: err,
      message: err.message,
      stack: err.stack,
    });
  }

  // Production error response (don't leak stack traces for non-operational errors)
  if (err.isOperational) {
    return res.status(err.statusCode).json({
      status: err.status,
      message: err.message,
    });
  }

  // Programming or unknown error
  return res.status(500).json({
    status: "error",
    message: "Something went wrong on the server.",
  });
};
