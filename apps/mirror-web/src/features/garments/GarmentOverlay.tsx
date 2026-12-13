import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { calculateGarmentGeometry } from "./garmentGeometry";
import { GarmentGeometrySmoother } from "./garmentSmoothing";
import type { GarmentConfig, GarmentGeometry } from "./garmentTypes";
import type { NormalizedLandmark, PoseState } from "../pose/poseTypes";

export type GarmentAssetStatus = "loading" | "ready" | "error" | "unavailable";
interface Props {
  videoRef: RefObject<HTMLVideoElement | null>;
  garment: GarmentConfig | null;
  color: string;
  landmarks: NormalizedLandmark[] | null;
  state: PoseState;
  onAssetStatus: (status: GarmentAssetStatus) => void;
}

interface LoadedAsset { src: string; image: HTMLImageElement }

export function GarmentOverlay({ videoRef, garment, color, landmarks, state, onAssetStatus }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const smootherRef = useRef(new GarmentGeometrySmoother());
  const targetGeometryRef = useRef<GarmentGeometry | null>(null);
  const currentGeometryRef = useRef<GarmentGeometry | null>(null);
  const frameRef = useRef<number | null>(null);
  const renderingRef = useRef(false);
  const frameCallbackRef = useRef<(timestamp: number) => void>(() => undefined);
  const [asset, setAsset] = useState<LoadedAsset | null>(null);
  const garmentRef = useRef(garment);
  const colorRef = useRef(color);
  const landmarksRef = useRef(landmarks);
  const stateRef = useRef(state);
  const assetRef = useRef(asset);
  garmentRef.current = garment;
  colorRef.current = color;
  landmarksRef.current = landmarks;
  stateRef.current = state;
  assetRef.current = asset;

  useEffect(() => {
    smootherRef.current.reset();
    targetGeometryRef.current = null;
    currentGeometryRef.current = null;
    setAsset(null);
    if (!garment) {
      onAssetStatus("unavailable");
      return;
    }
    onAssetStatus("loading");
    const image = new Image();
    let settled = false;
    const loaded = () => {
      if (settled) return;
      settled = true;
      if (!image.naturalWidth || !image.naturalHeight) {
        onAssetStatus("error");
        return;
      }
      setAsset({ src: garment.src, image });
      onAssetStatus("ready");
    };
    const failed = () => {
      if (settled) return;
      settled = true;
      setAsset(null);
      onAssetStatus("error");
    };
    image.addEventListener("load", loaded, { once: true });
    image.addEventListener("error", failed, { once: true });
    image.src = garment.src;
    if (image.complete) queueMicrotask(image.naturalWidth ? loaded : failed);
    return () => {
      image.removeEventListener("load", loaded);
      image.removeEventListener("error", failed);
    };
  }, [garment, onAssetStatus]);

  const drawFrame = useCallback((timestamp: number): boolean => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !video) return false;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return false;
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(bounds.width * dpr);
    const pixelHeight = Math.round(bounds.height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, bounds.width, bounds.height);

    const selectedGarment = garmentRef.current;
    const target = targetGeometryRef.current;
    const selectedAsset = assetRef.current;
    if (!renderingRef.current || stateRef.current !== "tracking" || !selectedGarment || !target
      || !video.videoWidth || !video.videoHeight || !selectedAsset || selectedAsset.src !== selectedGarment.src) {
      return false;
    }
    const smoothed = smootherRef.current.update(target, timestamp);
    if (!smoothed) return false;
    currentGeometryRef.current = smoothed;

    context.save();
    context.translate(smoothed.anchorX, smoothed.anchorY);
    context.rotate(smoothed.rotation);
    const drawX = -smoothed.width * selectedGarment.shoulderAnchor.x;
    const drawY = -smoothed.height * selectedGarment.shoulderAnchor.y;
    context.drawImage(selectedAsset.image, drawX, drawY, smoothed.width, smoothed.height);
    context.globalCompositeOperation = "source-atop";
    context.globalAlpha = selectedGarment.tintOpacity;
    context.fillStyle = colorRef.current;
    context.fillRect(drawX, drawY, smoothed.width, smoothed.height);
    context.restore();
    return true;
  }, [videoRef]);

  const scheduleFrame = useCallback(() => {
    if (frameRef.current !== null) return;
    frameRef.current = requestAnimationFrame((timestamp) => frameCallbackRef.current(timestamp));
  }, []);

  const stopLoop = useCallback(() => {
    renderingRef.current = false;
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    targetGeometryRef.current = null;
    currentGeometryRef.current = null;
    smootherRef.current.reset();
    drawFrame(performance.now());
  }, [drawFrame]);

  const startLoop = useCallback(() => {
    if (renderingRef.current) return;
    renderingRef.current = true;
    scheduleFrame();
  }, [scheduleFrame]);

  frameCallbackRef.current = (timestamp) => {
    frameRef.current = null;
    if (!renderingRef.current) return;
    if (!drawFrame(timestamp)) {
      renderingRef.current = false;
      currentGeometryRef.current = null;
      smootherRef.current.reset();
      return;
    }
    scheduleFrame();
  };

  const refreshTarget = useCallback(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    const selectedGarment = garmentRef.current;
    const points = landmarksRef.current;
    const selectedAsset = assetRef.current;
    if (stateRef.current !== "tracking" || !selectedGarment || !points
      || !video?.videoWidth || !video.videoHeight || !selectedAsset || selectedAsset.src !== selectedGarment.src) {
      stopLoop();
      return false;
    }
    const bounds = canvas?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) {
      stopLoop();
      return false;
    }
    const target = calculateGarmentGeometry(
      points,
      { width: video.videoWidth, height: video.videoHeight },
      { width: bounds.width, height: bounds.height },
      selectedGarment,
    );
    if (!target) {
      stopLoop();
      return false;
    }
    targetGeometryRef.current = target;
    startLoop();
    return true;
  }, [videoRef, startLoop, stopLoop]);

  useEffect(() => {
    refreshTarget();
  }, [landmarks, state, garment, asset, refreshTarget]);

  const handleResize = useCallback(() => {
    if (!refreshTarget()) drawFrame(performance.now());
  }, [drawFrame, refreshTarget]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(handleResize);
    observer.observe(canvas);
    window.addEventListener("resize", handleResize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", handleResize);
      renderingRef.current = false;
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
      targetGeometryRef.current = null;
      currentGeometryRef.current = null;
      smootherRef.current.reset();
      const context = canvas.getContext("2d");
      context?.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [handleResize]);

  return <canvas ref={canvasRef} className="garment-overlay" aria-hidden="true" data-testid="garment-overlay" />;
}
