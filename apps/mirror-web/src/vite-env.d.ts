/// <reference types="vite/client" />

declare module "@mediapipe/tasks-vision/vision_wasm_module_internal.js?raw" {
  const source: string;
  export default source;
}

declare module "@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url" {
  const url: string;
  export default url;
}
