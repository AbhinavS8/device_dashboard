import z from "zod";

export const createDeviceSchema = z.object({
  name: z.string().trim().min(1).max(50),
  location: z.string().max(100).trim().optional(),
});

export const updateDeviceSchema = createDeviceSchema.partial();
