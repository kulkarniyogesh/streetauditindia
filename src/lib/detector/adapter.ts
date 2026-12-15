import type { DetectorDetection } from "../report/types";

/**
 * Typed seam between the report pipeline and a real on-device detector.
 *
 * Nothing in this file runs inference. `StubDetectorAdapter` exists so the
 * photo path can be wired end-to-end today; replacing it with an ONNX Runtime
 * Web / LiteRT implementation requires no change in `src/routes/index.tsx`.
 */
export interface DetectorFrame {
  kind: "photo" | "video-frame";
  dataUrl?: string;
  width?: number;
  height?: number;
}

export interface DetectorAdapter {
  readonly id: string;
  /** False for the stub, true once a real model is loaded. */
  readonly real: boolean;
  detect(frame: DetectorFrame): Promise<DetectorDetection[]>;
  dispose?(): void;
}

/**
 * STUB — NOT INFERENCE. Returns exactly the detections it was constructed with
 * and is used only to prove the pipeline and the dev demo. Do not ship this as
 * the production detector.
 */
export class StubDetectorAdapter implements DetectorAdapter {
  readonly id = "stub";
  readonly real = false;
  private readonly detections: DetectorDetection[];

  constructor(detections: DetectorDetection[] = []) {
    this.detections = detections.map((detection) => ({
      ...detection,
      bbox: [...detection.bbox] as [number, number, number, number],
    }));
  }

  async detect(_frame: DetectorFrame): Promise<DetectorDetection[]> {
    return this.detections.map((detection) => ({
      ...detection,
      bbox: [...detection.bbox] as [number, number, number, number],
    }));
  }
}

/**
 * Deterministic demo detections for `?mockDetector=1`. Clearly labelled so it
 * cannot be mistaken for model output in the UI or in logs.
 */
export function createMockDetections(): DetectorDetection[] {
  return [
    { classId: "pothole", score: 0.91, bbox: [0.22, 0.62, 0.27, 0.16] },
    { classId: "crack", score: 0.78, bbox: [0.55, 0.7, 0.3, 0.08] },
    { classId: "litter_pile", score: 0.84, bbox: [0.64, 0.58, 0.18, 0.14] },
  ];
}
