import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { calculateGarmentGeometry } from "./garmentGeometry";
import { GarmentGeometrySmoother } from "./garmentSmoothing";
import type { GarmentConfig } from "./garmentTypes";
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

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !video) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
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
    const points = landmarksRef.current;
    const selectedAsset = assetRef.current;
    if (stateRef.current !== "tracking" || !selectedGarment || !points
      || !video.videoWidth || !video.videoHeight || !selectedAsset || selectedAsset.src !== selectedGarment.src) {
      smootherRef.current.reset();
      return;
    }
    const geometry = calculateGarmentGeometry(
      points,
      { width: video.videoWidth, height: video.videoHeight },
      { width: bounds.width, height: bounds.height },
      selectedGarment,
    );
    if (!geometry) {
      smootherRef.current.reset();
      return;
    }
    const smoothed = smootherRef.current.update(geometry, performance.now());
    if (!smoothed) return;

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
  }, [videoRef]);

  useEffect(() => {
    draw();
  }, [draw, garment, color, landmarks, state, asset]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    window.addEventListener("resize", draw);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", draw);
      const context = canvas.getContext("2d");
      context?.clearRect(0, 0, canvas.width, canvas.height);
      smootherRef.current.reset();
    };
  }, [draw]);

  return <canvas ref={canvasRef} className="garment-overlay" aria-hidden="true" data-testid="garment-overlay" />;
}
