export const ONLINE_WINDOW_MS = 60 * 1000;

// A device seen at or after this moment counts as online.
export const onlineCutoff = () => new Date(Date.now() - ONLINE_WINDOW_MS);
