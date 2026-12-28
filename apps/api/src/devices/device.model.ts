import mongoose from "mongoose";

const deviceSchema = new mongoose.Schema(
    {
        ownerId: {type: mongoose.Schema.Types.ObjectId, required: true},
        name: {type: String, required: true},
        location: {type: String},
        lastSeenAt: {type: Date}

    },
    { timestamps: true },
)

deviceSchema.index({ ownerId: 1, name: 1 }, { unique: true });

export const Device = mongoose.model("Device", deviceSchema);