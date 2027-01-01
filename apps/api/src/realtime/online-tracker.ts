import { ONLINE_WINDOW_MS } from "../devices/online.js";

//   seen(deviceId):
//     timer = the timer for this device
//     if there is one → clear it
//     otherwise       → onChange(deviceId, true)

//     store a new timer, which after ONLINE_WINDOW_MS:
//       removes itself from the map
//       calls onChange(deviceId, false)

//   return { seen }

export function createOnlineTracker(onChange: (deviceId: string, online: boolean) => void) {
  const timers = new Map<string, NodeJS.Timeout>();

  function seen(deviceId: string) {
    const timer = timers.get(deviceId);

    if (timer) {
      clearTimeout(timer);
    } else {
      // newly online
      onChange(deviceId, true);
    }

    const newTimer = setTimeout(() => {
      timers.delete(deviceId);
      onChange(deviceId, false);
    }, ONLINE_WINDOW_MS);

    timers.set(deviceId, newTimer);
  }

  return { seen };
}
