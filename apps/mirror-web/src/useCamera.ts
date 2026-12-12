import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export type CameraStatus = "off" | "starting" | "active" | "error";
type CameraState = { status: CameraStatus; message: string };

function errorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Camera permission was blocked. Allow camera access in browser settings, then try again.";
  if (name === "NotFoundError" || name === "DevicesNotFoundError") return "No camera was found. Connect a camera and try again.";
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") return "The camera is busy or unavailable. Close other apps using it, then try again.";
  return "The camera could not start. Check browser permissions and try again.";
}

export function useCamera(videoRef: RefObject<HTMLVideoElement | null>) {
  const [state, setState] = useState<CameraState>({ status: "off", message: "" });
  const streamRef = useRef<MediaStream | null>(null);
  const startingRef = useRef(false);
  const mountedRef = useRef(true);
  const visibilityVersion = useRef(0);

  const stop = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    stream?.getTracks().forEach((track) => track.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    if (mountedRef.current) setState({ status: "off", message: "" });
  }, [videoRef]);

  const start = useCallback(async () => {
    if (startingRef.current || streamRef.current) return;
    const startVisibilityVersion = visibilityVersion.current;
    startingRef.current = true;
    setState({ status: "starting", message: "" });
    if (!navigator.mediaDevices?.getUserMedia) {
      startingRef.current = false;
      setState({ status: "error", message: "Camera access is unavailable in this browser or page context." });
      return;
    }
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      if (!mountedRef.current || !videoRef.current || document.visibilityState === "hidden" || visibilityVersion.current !== startVisibilityVersion) {
        stream.getTracks().forEach((track) => track.stop());
        if (mountedRef.current) setState({ status: "off", message: "" });
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      video.srcObject = stream;
      stream.getVideoTracks().forEach((track) => track.addEventListener("ended", () => {
        if (mountedRef.current && streamRef.current === stream) {
          streamRef.current = null;
          video.srcObject = null;
          setState({ status: "error", message: "Camera disconnected. Reconnect it and try again." });
        }
      }, { once: true }));
      await video.play();
      if (mountedRef.current && streamRef.current === stream) setState({ status: "active", message: "" });
    } catch (error) {
      const ownsStream = stream !== null && streamRef.current === stream;
      if (ownsStream && stream) {
        streamRef.current = null;
        stream.getTracks().forEach((track) => track.stop());
      }
      if (mountedRef.current && (stream === null || ownsStream)) setState({ status: "error", message: errorMessage(error) });
    } finally { startingRef.current = false; }
  }, [videoRef]);

  useEffect(() => {
    mountedRef.current = true;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        visibilityVersion.current += 1;
        if (streamRef.current) stop();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      mountedRef.current = false;
      document.removeEventListener("visibilitychange", onVisibility);
      const stream = streamRef.current;
      streamRef.current = null;
      stream?.getTracks().forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [stop, videoRef]);

  return { ...state, start, stop };
}
