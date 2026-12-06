import { describe, expect, test } from "bun:test";
import { formatElapsed, statusKey, WAKING_AFTER_SEC } from "./generation-status";

describe("statusKey", () => {
  test("a busy server shows the retry countdown", () => {
    expect(statusKey("retrying", 0, 0)).toBe("player.status.retrying");
  });
  test("long silence before any audio reads as the engine waking up", () => {
    expect(statusKey("connecting", 0, WAKING_AFTER_SEC)).toBe("composer.waking");
  });
  test("a fresh request or one that already produced chunks is plain generating", () => {
    expect(statusKey("connecting", 0, WAKING_AFTER_SEC - 1)).toBe("composer.working");
    expect(statusKey("connecting", 2, 30)).toBe("composer.working");
    expect(statusKey("streaming", 0, 30)).toBe("composer.working");
  });
});

describe("formatElapsed", () => {
  test("renders m:ss", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(7)).toBe("0:07");
    expect(formatElapsed(125)).toBe("2:05");
  });
});
