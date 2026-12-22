import { describe, expect, it } from "vitest";
import { createDemoEvent, isRfidEvent } from "./rfidContract";
import { DEMO_TAG_MAPPINGS, resolveDemoTag } from "./tagMapping";

describe("RFID demo contract and catalog mapping", () => {
  it("creates and validates the normalized UTC event contract", () => {
    const event = createDemoEvent("rfid.tag_detected", "DEMO-TAG-LINEN-OAT-M", 1);
    expect(isRfidEvent(event)).toBe(true);
    expect(event.reader_id).toBe("demo-reader-01");
    expect(event.occurred_at).toMatch(/Z$/);
  });

  it("rejects malformed event names, blank IDs, and invalid timestamps", () => {
    const event = createDemoEvent("rfid.tag_lost", "DEMO-TAG-LINEN-OAT-M", 2);
    expect(isRfidEvent({ ...event, event_type: "rfid.other" })).toBe(false);
    expect(isRfidEvent({ ...event, tag_id: "  " })).toBe(false);
    expect(isRfidEvent({ ...event, occurred_at: "yesterday" })).toBe(false);
    expect(isRfidEvent({ ...event, occurred_at: "2026-12-22T12:00:00+01:00" })).toBe(false);
    expect(isRfidEvent({ ...event, sequence: 0 })).toBe(false);
    expect(isRfidEvent({ ...event, sequence: 1.5 })).toBe(false);
  });

  it("maps three synthetic demo tags to existing catalog variants only", () => {
    expect(DEMO_TAG_MAPPINGS).toHaveLength(3);
    expect(resolveDemoTag("DEMO-TAG-LINEN-OAT-M")?.product.name).toBe("Relaxed linen shirt");
    expect(resolveDemoTag("DEMO-TAG-TEE-SAGE-M")?.variant.size).toBe("M");
    expect(resolveDemoTag("DEMO-TAG-TROUSER-CHARCOAL-L")?.product.name).toBe("Everyday wide trouser");
    expect(resolveDemoTag("DEMO-TAG-UNKNOWN")).toBeNull();
  });
});
