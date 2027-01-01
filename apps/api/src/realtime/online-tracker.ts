// createOnlineTracker(onChange):
//   timers = new Map<string, NodeJS.Timeout>()

//   seen(deviceId):
//     timer = the timer for this device
//     if there is one → clear it
//     otherwise       → onChange(deviceId, true)

//     store a new timer, which after ONLINE_WINDOW_MS:
//       removes itself from the map
//       calls onChange(deviceId, false)

//   return { seen }

export function createOnlineTracker(onChange: () => void) {

    function seen(deviceId: string) {

    }

    return seen;
}