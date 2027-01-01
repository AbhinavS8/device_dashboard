import z from "zod";

export const readingSchema = z
  .object({
    ts: z.iso.datetime(),
    temperature: z.number().min(-100).max(200).optional(),
    humidity: z.number().min(0).max(100).optional(),
  })
  .refine((reading) => {
    return reading.temperature !== undefined || reading.humidity !== undefined;
  }, "needs at least one value");

  export type LiveReading = z.infer<typeof readingSchema> & { deviceId: string };