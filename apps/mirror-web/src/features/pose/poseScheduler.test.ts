import { describe, expect, it } from "vitest";
import { decideFrame } from "./poseScheduler";

describe("pose frame scheduling", () => {
  it("waits for the configured inference interval and ignores duplicate video frames", () => {
    expect(decideFrame(100, 0, 8, false, 1, 0)).toBe("wait");
    expect(decideFrame(130, 0, 8, false, 1, 1)).toBe("duplicate");
    expect(decideFrame(130, 0, 8, false, 2, 1)).toBe("infer");
  });

  it("counts a new frame as skipped when the worker is still busy", () => {
    expect(decideFrame(130, 0, 8, true, 2, 1)).toBe("skip");
  });
});
