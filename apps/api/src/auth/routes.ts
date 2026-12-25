import { Router } from "express";
import { registerSchema } from "./schemas.js";
import { hashPassword } from "./password.js";
import { User } from "./user.model.js";
import mongoose from "mongoose";
import { AppError } from "../errors.js";


export const authRouter : Router = Router();
authRouter.post("/register", async (req, res) => { 

    const input = registerSchema.parse(req.body);

    try {
        const user = await User.create({
            email : input.email,
            displayName : input.displayName,
            passwordHash : await hashPassword(input.password)
        })

        res.status(201).json({ id: user.id, email: user.email, displayName: user.displayName });
    } catch(err) {
        if (err instanceof mongoose.mongo.MongoServerError && err.code === 11000) {
            throw new AppError(409,"EMAIL_TAKEN","this email is already registered")
        }
        throw err;
    }


});