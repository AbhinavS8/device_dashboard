// example { "error": { "code": "DEVICE_NOT_FOUND", "message": "Device not found", "details": [] } }
export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};
