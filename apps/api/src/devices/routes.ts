import { Router } from "express";
import { createRequireAuth } from "../auth/auth-middleware.js";
import { Device } from "./device.model.js";

// The one place that decides what a device looks like to the outside.
function toResponse(device: InstanceType<typeof Device>) {
  return {
    id: device.id,
    name: device.name,
    location: device.location ?? null,
    lastSeenAt: device.lastSeenAt ?? null,
  };
}

export function createDevicesRouter(jwtSecret: string): Router {
  const devicesRouter = Router();

  devicesRouter.use(createRequireAuth(jwtSecret));

  devicesRouter.get("/", async (_req, res) => {
    const devices = await Device.find({ ownerId: res.locals.userId as string }).sort({ name: 1 });
    res.status(200).json({ data: devices.map(toResponse) });
  });

  return devicesRouter;
}
