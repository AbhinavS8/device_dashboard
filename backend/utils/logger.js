const logLevel = process.env.LOG_LEVEL || "info";

const levels = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

function formatLog(level, message, meta = {}) {
  const logObject = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...meta,
  };

  if (meta instanceof Error) {
    logObject.error = {
      message: meta.message,
      stack: meta.stack,
    };
  }

  return JSON.stringify(logObject);
}

const logger = {
  error: (message, meta) => {
    if (levels[logLevel] >= levels.error) {
      console.error(formatLog("error", message, meta));
    }
  },
  warn: (message, meta) => {
    if (levels[logLevel] >= levels.warn) {
      console.warn(formatLog("warn", message, meta));
    }
  },
  info: (message, meta) => {
    if (levels[logLevel] >= levels.info) {
      console.log(formatLog("info", message, meta));
    }
  },
  debug: (message, meta) => {
    if (levels[logLevel] >= levels.debug) {
      console.log(formatLog("debug", message, meta));
    }
  },
};

module.exports = logger;
