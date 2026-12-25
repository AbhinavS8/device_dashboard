import mongoose from "mongoose";

// 1. The schema: what one stored user looks like
const userSchema = new mongoose.Schema(
  {
    displayName: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
  },
  { timestamps: true },
);

// 2. The model: how your code reaches the "users" collection
export const User = mongoose.model("User", userSchema);
