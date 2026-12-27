import { z } from "zod";

// Shared, so register and login always clean the email the same way.
const emailField = z.string().trim().toLowerCase().pipe(z.email());

export const registerSchema = z.object({
  displayName: z.string().trim().min(1).max(50),
  email: emailField,
  password: z.string().min(8).max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailField,
  // No minimum length
  password: z.string().min(1).max(128),
});

export type LoginInput = z.infer<typeof loginSchema>;
