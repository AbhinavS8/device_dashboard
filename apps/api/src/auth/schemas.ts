import { z } from "zod";

export const registerSchema = z.object({
  displayName: z.string().trim().min(1).max(50),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8).max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;
