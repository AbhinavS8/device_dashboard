/** Device types the system can handle */
export const DEVICE_TYPES = ["env-sensor"] as const;

export type DeviceType = (typeof DEVICE_TYPES)[number];
