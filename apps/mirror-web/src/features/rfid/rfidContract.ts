type RfidEventFields = {
  event_id: string;
  reader_id: string;
  tag_id: string;
  sequence: number;
  occurred_at: string;
};
export type RfidEvent =
  | (RfidEventFields & { event_type: "rfid.tag_detected" })
  | (RfidEventFields & { event_type: "rfid.tag_lost" });

export function isRfidEvent(value: unknown): value is RfidEvent {
  if (!value || typeof value !== "object") return false;
  const event = value as Record<string, unknown>;
  if (Object.keys(event).sort().join(",") !== "event_id,event_type,occurred_at,reader_id,sequence,tag_id") return false;
  if (event.event_type !== "rfid.tag_detected" && event.event_type !== "rfid.tag_lost") return false;
  if (typeof event.event_id !== "string" || !event.event_id.trim() || event.event_id.length > 120) return false;
  if (typeof event.reader_id !== "string" || !event.reader_id.trim() || event.reader_id.length > 120) return false;
  if (typeof event.tag_id !== "string" || !event.tag_id.trim() || event.tag_id.length > 160) return false;
  if (!Number.isSafeInteger(event.sequence) || Number(event.sequence) < 1) return false;
  if (typeof event.occurred_at !== "string" || !/^\d{4}-\d\d-\d\dT.*(?:Z|\+00:00)$/.test(event.occurred_at)) return false;
  return Number.isFinite(Date.parse(event.occurred_at));
}

export const DEMO_READER_ID = "demo-reader-01";

export function createDemoEvent(event_type: RfidEvent["event_type"], tag_id: string, sequence: number, reader_id = DEMO_READER_ID): RfidEvent {
  const fields: RfidEventFields = {
    event_id: globalThis.crypto?.randomUUID?.() ?? `demo-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    reader_id,
    tag_id,
    sequence,
    occurred_at: new Date().toISOString(),
  };
  return event_type === "rfid.tag_detected"
    ? { ...fields, event_type: "rfid.tag_detected" }
    : { ...fields, event_type: "rfid.tag_lost" };
}
