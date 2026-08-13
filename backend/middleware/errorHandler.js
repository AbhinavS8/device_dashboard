const logger = require("../utils/logger");
const AppError = require("../utils/AppError");

const handleCastErrorDB = (err) => {
  const message = `Invalid ${err.path}: ${err.value}`;
  return new AppError(message, 400);
};

const handleDuplicateFieldsDB = (err) => {
  const value = err.keyValue ? Object.values(err.keyValue)[0] : "";
  const message = `Duplicate field value: '${value}'. Please use another value!`;
  return new AppError(message, 400);
};

const handleValidationErrorDB = (err) => {
  const errors = err.errors ? Object.values(err.errors).map((el) => el.message) : [err.message];
  const message = `Invalid input data. ${errors.join(". ")}`;
  return new AppError(message, 400);
};

const handleJWTError = () =>
  new AppError("Invalid token. Please log in again!", 401);

const handleJWTExpiredError = () =>
  new AppError("Your token has expired! Please log in again.", 401);

module.exports = function errorHandler(err, req, res, _next) {
  let error = err;

  if (err.name === "CastError") error = handleCastErrorDB(err);
  if (err.code === 11000) error = handleDuplicateFieldsDB(err);
  if (err.name === "ValidationError") error = handleValidationErrorDB(err);
  if (err.name === "JsonWebTokenError") error = handleJWTError();
  if (err.name === "TokenExpiredError") error = handleJWTExpiredError();

  error.statusCode = error.statusCode || 500;
  error.status = error.status || "error";

  logger.error(error.message || "Unhandled error", {
    statusCode: error.statusCode,
    url: req.originalUrl,
    method: req.method,
    stack: err.stack,
  });

  if (process.env.NODE_ENV === "development") {
    return res.status(error.statusCode).json({
      status: error.status,
      error: error,
      message: error.message,
      stack: err.stack,
    });
  }

  // Return operational / validation error messages
  if (error.isOperational) {
    return res.status(error.statusCode).json({
      status: error.status,
      message: error.message,
    });
  }

  // Fallback for general errors
  return res.status(error.statusCode).json({
    status: error.status,
    message: error.message || "Something went wrong on the server.",
  });
};
