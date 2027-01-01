import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ONLINE_WINDOW_MS } from "../devices/online.js";
import { createOnlineTracker } from "./online-tracker.js";

const onChange = vi.fn();
let tracker: ReturnType<typeof createOnlineTracker>;

// A fake clock, so a minute passes instantly.
beforeEach(() => {
  vi.useFakeTimers();
  onChange.mockReset();
  tracker = createOnlineTracker(onChange);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("seen", () => {
  it("announces a device once, however often it is seen", () => {
    tracker.seen("kitchen");
    tracker.seen("kitchen");
    tracker.seen("kitchen");

    expect(onChange.mock.calls).toEqual([["kitchen", true]]);
  });

  it("announces a device as offline after a full window of silence", () => {
    tracker.seen("kitchen");
    onChange.mockReset();

    vi.advanceTimersByTime(ONLINE_WINDOW_MS - 1);
    expect(onChange).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onChange.mock.calls).toEqual([["kitchen", false]]);
  });

  it("starts the window again with every reading", () => {
    tracker.seen("kitchen");
    vi.advanceTimersByTime(ONLINE_WINDOW_MS - 1);
    tracker.seen("kitchen");
    vi.advanceTimersByTime(ONLINE_WINDOW_MS - 1);

    expect(onChange.mock.calls).toEqual([["kitchen", true]]);
  });

  it("announces a device again when it comes back", () => {
    tracker.seen("kitchen");
    vi.advanceTimersByTime(ONLINE_WINDOW_MS);
    tracker.seen("kitchen");

    expect(onChange.mock.calls).toEqual([
      ["kitchen", true],
      ["kitchen", false],
      ["kitchen", true],
    ]);
  });

  it("keeps devices apart", () => {
    tracker.seen("kitchen");
    vi.advanceTimersByTime(ONLINE_WINDOW_MS / 2);
    tracker.seen("garage");
    vi.advanceTimersByTime(ONLINE_WINDOW_MS / 2);

    expect(onChange.mock.calls).toEqual([
      ["kitchen", true],
      ["garage", true],
      ["kitchen", false],
    ]);
  });
});

describe("resume", () => {
  const SECOND = 1000;

  it("waits only for the time that is left, without announcing the device as online", () => {
    tracker.resume("kitchen", new Date(Date.now() - 20 * SECOND));

    vi.advanceTimersByTime(ONLINE_WINDOW_MS - 20 * SECOND - 1);
    expect(onChange).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onChange.mock.calls).toEqual([["kitchen", false]]);
  });

  it("stays quiet when the device keeps sending after the restart", () => {
    tracker.resume("kitchen", new Date(Date.now() - 20 * SECOND));

    vi.advanceTimersByTime(10 * SECOND);
    tracker.seen("kitchen");
    vi.advanceTimersByTime(ONLINE_WINDOW_MS - 1);

    expect(onChange).not.toHaveBeenCalled();
  });
});
