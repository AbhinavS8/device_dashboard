import { Device } from "../devices/device.model.js";
import { ONLINE_WINDOW_MS, onlineCutoff } from "../devices/online.js";

export function createOnlineTracker(onChange: (deviceId: string, online: boolean) => void) {
  const timers = new Map<string, NodeJS.Timeout>();

  // Announces the device as offline after the delay, unless it is seen again first.
  function startTimer(deviceId: string, delay: number) {
    const newTimer = setTimeout(() => {
      timers.delete(deviceId);
      onChange(deviceId, false);
    }, delay);

    timers.set(deviceId, newTimer);
  }

  function seen(deviceId: string) {
    const timer = timers.get(deviceId);

    if (timer) {
      clearTimeout(timer);
    } else {
      // newly online
      onChange(deviceId, true);
    }

    startTimer(deviceId, ONLINE_WINDOW_MS);
  }

  function resume(deviceId: string, lastSeenAt: Date) {
    // start a timer, but only for the time that is left (used for restart)

    const time = ONLINE_WINDOW_MS - (Date.now() - lastSeenAt.getTime());

    startTimer(deviceId, time);
  }

  return { seen, resume };
}

type OnlineTracker = ReturnType<typeof createOnlineTracker>;

export async function resumeOnlineDevices(tracker: OnlineTracker) {
  const devices = await Device.find({ lastSeenAt: { $gte: onlineCutoff() } });

  for (const device of devices) {
    if (device.lastSeenAt) {
      tracker.resume(device.id, device.lastSeenAt);
    }
  }
}
