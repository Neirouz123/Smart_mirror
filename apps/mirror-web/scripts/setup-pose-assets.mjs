import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
const modelPath = path.join(root, "public", "models", "pose_landmarker_lite.task");
const modelUrl = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const expectedSha256 = "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a";
await mkdir(path.dirname(modelPath), { recursive: true });
let bytes;
try {
  bytes = await readFile(modelPath);
  console.log("Checking existing local pose model…");
} catch {
  console.log("Downloading the pinned MediaPipe Pose Landmarker Lite model from Google Storage…");
  const response = await fetch(modelUrl);
  if (!response.ok) throw new Error("Pose model download failed: HTTP " + response.status);
  bytes = Buffer.from(await response.arrayBuffer());
}
const actualSha256 = createHash("sha256").update(bytes).digest("hex");
if (actualSha256 !== expectedSha256) throw new Error("Pose model SHA-256 mismatch. Expected " + expectedSha256 + " but got " + actualSha256);
const temporaryPath = modelPath + ".tmp";
await writeFile(temporaryPath, bytes);
await rename(temporaryPath, modelPath);
console.log("Verified pose_landmarker_lite.task (" + bytes.length + " bytes, SHA-256 " + actualSha256 + ").");
