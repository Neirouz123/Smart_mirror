export type AssistanceEvent = {
  id: string;
  session_id: string;
  created_at: string;
  status: "pending" | "resolved" | "cancelled";
};

export async function requestAssistance(sessionId: string): Promise<AssistanceEvent> {
  const response = await fetch("/api/dev/assistance/requests", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: sessionId }),
  });
  if (!response.ok) throw new Error("The assistance service is unavailable.");
  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || !("event" in result)) throw new Error("The assistance service returned an invalid response.");
  return (result as { event: AssistanceEvent }).event;
}
