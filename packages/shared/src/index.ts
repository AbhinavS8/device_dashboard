/** Device types the system can handle */
export const DEVICE_TYPES = ["env-sensor"] as const;
// packages/shared/src/index.ts
export type { ApiErrorBody } from "./errors.js";
export type DeviceType = (typeof DEVICE_TYPES)[number];
