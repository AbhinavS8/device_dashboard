import z from "zod";

export const createDeviceSchema = z.object({
  name: z.string().trim().min(1).max(50),
  location: z.string().max(100).trim().optional(),
});

export const updateDeviceSchema = createDeviceSchema.partial();

export const listDevicesSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(50).optional(),
  status: z.enum(["online", "offline"]).optional(),
});
