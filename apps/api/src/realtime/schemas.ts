import mongoose from "mongoose";
import z from "zod";

export const watchSchema = z.object({
  deviceId: z
    .string()
    .toLowerCase()
    .refine((id) => mongoose.isValidObjectId(id)),
});
