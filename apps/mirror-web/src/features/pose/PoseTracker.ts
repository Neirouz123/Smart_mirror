import type { PoseWorkerMessage } from "./poseTypes";
export type PoseWorkerFactory = () => Worker;
export function createPoseWorker(): Worker {
  return new Worker(new URL("./pose.worker.ts", import.meta.url), { type: "module", name: "smartfit-pose" });
}
export class PoseTracker {
  readonly worker: Worker;
  private disposed = false;
  private readyResolve: (() => void) | null = null;
  private readyReject: ((error: Error) => void) | null = null;
  private disposalPromise: Promise<void> | null = null;
  readonly ready: Promise<void>;
  constructor(factory: PoseWorkerFactory = createPoseWorker) {
    this.worker = factory();
    this.ready = new Promise<void>((resolve, reject) => { this.readyResolve = resolve; this.readyReject = reject; });
    this.worker.addEventListener("message", this.onMessage);
    this.worker.addEventListener("error", this.onError);
    this.worker.addEventListener("messageerror", this.onMessageError);
    try {
      this.worker.postMessage({ type: "init" });
    } catch (error) {
      this.disposed = true;
      this.worker.removeEventListener("message", this.onMessage);
      this.worker.removeEventListener("error", this.onError);
      this.worker.removeEventListener("messageerror", this.onMessageError);
      this.worker.terminate();
      throw error;
    }
  }
  private onMessage = (event: MessageEvent<PoseWorkerMessage>) => {
    if (event.data.type === "ready") this.readyResolve?.();
    if (event.data.type === "error") this.readyReject?.(new Error(event.data.message ?? "Pose worker failed."));
  };
  private onError = (event: ErrorEvent) => this.readyReject?.(new Error(event.message || "Pose worker failed to load."));
  private onMessageError = () => this.readyReject?.(new Error("Pose worker sent an unreadable initialization message."));
  postFrame(bitmap: ImageBitmap, timestamp: number) {
    if (this.disposed) { bitmap.close(); return; }
    try {
      this.worker.postMessage({ type: "frame", bitmap, timestamp }, [bitmap]);
    } catch (error) {
      bitmap.close();
      throw error;
    }
  }
  dispose(): Promise<void> {
    if (this.disposalPromise) return this.disposalPromise;
    this.disposed = true;
    const worker = this.worker;
    worker.removeEventListener("message", this.onMessage);
    worker.removeEventListener("error", this.onError);
    worker.removeEventListener("messageerror", this.onMessageError);
    this.disposalPromise = new Promise((resolve) => {
      const timeout = window.setTimeout(() => { worker.terminate(); resolve(); }, 500);
      const onDisposed = (event: MessageEvent<PoseWorkerMessage>) => {
        if (event.data.type !== "disposed") return;
        window.clearTimeout(timeout); worker.removeEventListener("message", onDisposed);
        worker.terminate(); resolve();
      };
      worker.addEventListener("message", onDisposed);
      try { worker.postMessage({ type: "dispose" }); }
      catch { window.clearTimeout(timeout); worker.terminate(); resolve(); }
    });
    return this.disposalPromise;
  }
}
