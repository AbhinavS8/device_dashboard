import { Router } from "express";
import { createRequireAuth } from "../auth/auth-middleware.js";
import { Device } from "./device.model.js";
import { createDeviceSchema, listDevicesSchema, updateDeviceSchema } from "./schemas.js";
import mongoose from "mongoose";
import { AppError } from "../errors.js";
import { Reading } from "../telemetry/reading.model.js";
import { type DeviceLogins } from "../broker/broker-admin.js";
import { randomBytes } from "node:crypto";
import { ONLINE_WINDOW_MS } from "./online.js";

const onlineCutoff = () => new Date(Date.now() - ONLINE_WINDOW_MS);

// decides what a device looks like to the outside
function toResponse(device: InstanceType<typeof Device>) {
  return {
    id: device.id,
    name: device.name,
    location: device.location ?? null,
    lastSeenAt: device.lastSeenAt ?? null,
    online: device.lastSeenAt != null && device.lastSeenAt >= onlineCutoff(),
  };
}

// Turns a broken unique index into a 409. Any other error carries on unchanged.
function throwDeviceError(err: unknown): never {
  if (err instanceof mongoose.mongo.MongoServerError && err.code === 11000) {
    throw new AppError(
      409,
      "DEVICE_NAME_TAKEN",
      "this name is used by another device you have created",
    );
  }
  throw err;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function createDevicesRouter(jwtSecret: string, deviceLogins: DeviceLogins): Router {
  const devicesRouter = Router();

  devicesRouter.use(createRequireAuth(jwtSecret));

  // A malformed ID can't match any device, so treat it as not found instead of crashing.
  devicesRouter.param("id", (_req, _res, next, id) => {
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError(404, "DEVICE_NOT_FOUND", "device not found");
    }
    next();
  });

  devicesRouter.get("/", async (req, res) => {
    const params = listDevicesSchema.parse(req.query);

    const filter: mongoose.QueryFilter<InstanceType<typeof Device>> = {
      ownerId: res.locals.userId as string,
    };

    if (params.search) {
      filter.name = { $regex: escapeRegex(params.search), $options: "i" };
    }

    if (params.status === "online") {
      filter.lastSeenAt = { $gte: onlineCutoff() };
    }

    if (params.status === "offline") {
      filter.lastSeenAt = { $not: { $gte: onlineCutoff() } };
    }

    //skip page-1 * limit values
    const devices = await Device.find(filter)
      .sort({ name: 1 })
      .skip((params.page - 1) * params.limit)
      .limit(params.limit);

    const total = await Device.countDocuments(filter);

    res.status(200).json({
      data: devices.map(toResponse),
      pagination: { page: params.page, limit: params.limit, total: total },
    });
  });

  devicesRouter.post("/", async (req, res) => {
    const input = createDeviceSchema.parse(req.body);

    try {
      const device = await Device.create({
        ownerId: res.locals.userId as string,
        name: input.name,
        location: input.location,
      });

      const password = randomBytes(24).toString("base64url");

      try {
        await deviceLogins.createDeviceLogin(device.id, password);
      } catch (err) {
        req.log.error({ err, deviceId: device.id }, "could not create device login");
        await Device.deleteOne({ _id: device._id });
        throw new AppError(503, "BROKER_UNAVAILABLE", "could not create the device, try again");
      }

      res
        .status(201)
        .json({ ...toResponse(device), credentials: { username: device.id, password } });
    } catch (err) {
      throwDeviceError(err);
    }
  });

  devicesRouter.get("/:id", async (req, res) => {
    const device = await Device.findOne({
      _id: req.params.id,
      ownerId: res.locals.userId as string,
    });

    if (!device) {
      throw new AppError(404, "DEVICE_NOT_FOUND", "device not found");
    }

    res.status(200).json(toResponse(device));
  });

  devicesRouter.delete("/:id", async (req, res) => {
    const device = await Device.findOneAndDelete({
      _id: req.params.id,
      ownerId: res.locals.userId as string,
    });

    if (!device) {
      throw new AppError(404, "DEVICE_NOT_FOUND", "device not found");
    }

    try {
      await deviceLogins.deleteDeviceLogin(device.id);
    } catch (err) {
      req.log.error({ err, deviceId: device.id }, "could not delete device login");
    }

    await Reading.deleteMany({ "meta.deviceId": device._id });

    res.status(204).end();
  });

  devicesRouter.patch("/:id", async (req, res) => {
    const input = updateDeviceSchema.parse(req.body);

    try {
      const device = await Device.findOneAndUpdate(
        { _id: req.params.id, ownerId: res.locals.userId as string },
        input,
        { returnDocument: "after" },
      );

      if (!device) {
        throw new AppError(404, "DEVICE_NOT_FOUND", "device not found");
      }

      res.status(200).json(toResponse(device));
    } catch (err) {
      throwDeviceError(err);
    }
  });

  devicesRouter.post("/:id/credentials/rotate", async (req, res) => {
    const device = await Device.findOne({
      _id: req.params.id,
      ownerId: res.locals.userId as string,
    });

    if (!device) {
      throw new AppError(404, "DEVICE_NOT_FOUND", "device not found");
    }

    const password = randomBytes(24).toString("base64url");

    try {
      await deviceLogins.replaceDevicePassword(device.id, password);
    } catch (err) {
      req.log.error({ err, deviceId: device.id }, "could not replace device password");
      throw new AppError(
        503,
        "BROKER_UNAVAILABLE",
        "could not replace the device password, try again",
      );
    }

    res.status(200).json({ ...toResponse(device), credentials: { username: device.id, password } });
  });

  return devicesRouter;
}
