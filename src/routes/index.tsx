import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { analyzeMedia } from "@/lib/analyze.functions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { shareReport } from "@/lib/social-sharing";
import { ChecklistPanel } from "@/components/checklist/ChecklistPanel";
import { createTranslator, LOCALES, type Locale } from "@/lib/i18n";
import { buildReport } from "@/lib/report/builder";
import type { ChecklistAnswer, DetectorDetection, Report } from "@/lib/report/types";
import {
  StubDetectorAdapter,
  createMockDetections,
  type DetectorAdapter,
} from "@/lib/detector/adapter";
import {
  Camera,
  Video,
  Square,
  MapPin,
  Loader2,
  Download,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Share2,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "StreetAudit — AI Road & Footpath Reporter" },
      {
        name: "description",
        content:
          "Capture photos and videos of street issues — potholes, footpath, encroachments, traffic and pedestrian hazards — with GPS-stamped media and AI-generated audit reports.",
      },
      { property: "og:title", content: "StreetAudit — AI Road & Footpath Reporter" },
      {
        property: "og:description",
        content:
          "Capture photos and videos of street issues — potholes, footpath, encroachments, traffic and pedestrian hazards — with GPS-stamped media and AI-generated audit reports.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Coords = { lat: number; lng: number; accuracy?: number; address?: string };
/** Gemini's own loose shape, kept only for the dev baseline comparison. */
type BaselineReport = Awaited<ReturnType<typeof analyzeMedia>>;

const MAX_VIDEO_MS = 15_000;

/**
 * Exported so the offline Capacitor/APK entry (cap/main.tsx) can mount the same
 * screen without TanStack Start's SSR pipeline. The web route below is unchanged.
 */
export function Index() {
  const analyze = useServerFn(analyzeMedia);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);

  const [coords, setCoords] = useState<Coords | null>(null);
  const [now, setNow] = useState<Date>(new Date());
  const [cameraReady, setCameraReady] = useState(false);
  const [mode, setMode] = useState<"photo" | "video">("photo");
  const [isRecording, setIsRecording] = useState(false);
  const [recordSecs, setRecordSecs] = useState(0);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [capturedVideo, setCapturedVideo] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [facing, setFacing] = useState<"environment" | "user">("environment");

  // Deterministic reporting state. The detector seam is swappable; today it is
  // the stub (or ?mockDetector=1 demo boxes). No network call is made for text.
  const [locale, setLocale] = useState<Locale>("en");
  const [answers, setAnswers] = useState<ChecklistAnswer[]>([]);
  const [detections, setDetections] = useState<DetectorDetection[]>([]);
  const [analysisAt, setAnalysisAt] = useState<string | null>(null);
  const [analysisLocation, setAnalysisLocation] = useState<Coords | null>(null);
  const [detector] = useState<DetectorAdapter>(() => {
    if (typeof window === "undefined") return new StubDetectorAdapter();
    const mock = new URLSearchParams(window.location.search).get("mockDetector") === "1";
    return new StubDetectorAdapter(mock ? createMockDetections() : []);
  });
  const [geminiBaseline, setGeminiBaseline] = useState<BaselineReport | null>(null);
  const [baselineLoading, setBaselineLoading] = useState(false);

  const t = useMemo(() => createTranslator(locale), [locale]);

  const geminiEnabled = useMemo(
    () =>
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("geminiBaseline") === "1",
    [],
  );

  // Report is derived, not stored: editing the checklist or the language
  // re-assembles it deterministically from the same detector snapshot.
  const report: Report | null = useMemo(() => {
    if (!capturedImage || !analysisAt) return null;
    return buildReport({
      detections,
      answers,
      location: analysisLocation
        ? {
            lat: analysisLocation.lat,
            lng: analysisLocation.lng,
            address: analysisLocation.address,
          }
        : null,
      locale,
      generatedAt: analysisAt,
    });
  }, [capturedImage, analysisAt, detections, answers, analysisLocation, locale]);

  // Tick clock for overlay
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  // Get geolocation
  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        });
      },
      (err) => {
        console.warn("Geolocation error", err);
        toast.error("Location unavailable — enable GPS/location permissions");
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  // Reverse geocode (best-effort, free service)
  useEffect(() => {
    if (!coords || coords.address) return;
    const ctrl = new AbortController();
    (async () => {
      try {
        const r = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coords.lat}&lon=${coords.lng}`,
          { signal: ctrl.signal, headers: { Accept: "application/json" } },
        );
        if (!r.ok) return;
        const j = (await r.json()) as { display_name?: string };
        if (j.display_name) setCoords((c) => (c ? { ...c, address: j.display_name } : c));
      } catch {
        /* ignore */
      }
    })();
    return () => ctrl.abort();
  }, [coords?.lat, coords?.lng]);

  const startCamera = useCallback(async () => {
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: mode === "video",
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraReady(true);
    } catch (e) {
      console.error(e);
      toast.error("Camera access denied. Please allow camera permissions.");
    }
  }, [facing, mode]);

  useEffect(() => {
    startCamera();
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing, mode]);

  const drawOverlay = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const lines: string[] = [];
    lines.push("STREETAUDIT");
    if (coords) {
      lines.push(`GPS: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`);
      if (coords.address) {
        // truncate long addresses
        const addr =
          coords.address.length > 70 ? coords.address.slice(0, 67) + "…" : coords.address;
        lines.push(addr);
      }
    } else {
      lines.push("GPS: unavailable");
    }
    lines.push(new Date().toLocaleString());

    const pad = Math.round(w * 0.015);
    const fontSize = Math.max(14, Math.round(w * 0.022));
    const lineH = Math.round(fontSize * 1.35);
    const boxH = lineH * lines.length + pad * 2;

    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, h - boxH, w, boxH);

    ctx.fillStyle = "#fff";
    ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
    ctx.textBaseline = "top";
    lines.forEach((ln, i) => {
      if (i === 0) {
        ctx.fillStyle = "#fbbf24";
        ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
      } else {
        ctx.fillStyle = "#fff";
        ctx.font = `500 ${fontSize}px system-ui, -apple-system, sans-serif`;
      }
      ctx.fillText(ln, pad, h - boxH + pad + i * lineH);
    });
  };

  /**
   * Local photo path: detector seam -> detections -> deterministic report.
   * Text assembly never leaves the device; only the optional Gemini baseline
   * below makes a network call.
   */
  const runLocalAnalysis = useCallback(
    async (dataUrl: string, kind: "photo" | "video") => {
      setAnalyzing(true);
      try {
        const found = await detector.detect({
          kind: kind === "video" ? "video-frame" : "photo",
          dataUrl,
        });
        setDetections(found);
        setAnalysisLocation(coords ? { ...coords } : null);
        setAnalysisAt(new Date().toISOString());
      } catch (e) {
        console.error(e);
        toast.error("On-device analysis failed");
      } finally {
        setAnalyzing(false);
      }
    },
    [detector, coords],
  );

  const capturePhoto = useCallback(() => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    drawOverlay(ctx, w, h);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    setCapturedImage(dataUrl);
    setCapturedVideo(null);
    setAnswers([]);
    setDetections([]);
    setAnalysisAt(null);
    setGeminiBaseline(null);
    runLocalAnalysis(dataUrl, "photo");
  }, [cameraReady, coords, runLocalAnalysis]);

  const startRecording = useCallback(async () => {
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream || !cameraReady) return;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    recordCanvasRef.current = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const paint = () => {
      ctx.drawImage(video, 0, 0, w, h);
      drawOverlay(ctx, w, h);
      rafRef.current = requestAnimationFrame(paint);
    };
    paint();

    const canvasStream = canvas.captureStream(30);
    stream.getAudioTracks().forEach((t) => canvasStream.addTrack(t));

    const mimeCandidates = [
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";

    recordChunksRef.current = [];
    const rec = new MediaRecorder(canvasStream, mimeType ? { mimeType } : undefined);
    recorderRef.current = rec;
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) recordChunksRef.current.push(e.data);
    };
    rec.onstop = async () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      const blob = new Blob(recordChunksRef.current, { type: mimeType || "video/webm" });
      const url = URL.createObjectURL(blob);
      setCapturedVideo(url);
      // Capture snapshot frame with overlay for the detector
      const snap = canvas.toDataURL("image/jpeg", 0.85);
      setCapturedImage(snap);
      setAnswers([]);
      setDetections([]);
      setAnalysisAt(null);
      setGeminiBaseline(null);
      runLocalAnalysis(snap, "video");
    };
    rec.start();
    setIsRecording(true);
    setRecordSecs(0);

    const startedAt = Date.now();
    const interval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setRecordSecs(elapsed);
      if (elapsed * 1000 >= MAX_VIDEO_MS) {
        clearInterval(interval);
        stopRecording();
      }
    }, 250);
    (rec as unknown as { _interval?: number })._interval = interval as unknown as number;
  }, [cameraReady, coords, runLocalAnalysis]);

  const stopRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    const anyRec = rec as unknown as { _interval?: number };
    if (anyRec._interval) clearInterval(anyRec._interval);
    if (rec.state !== "inactive") rec.stop();
    setIsRecording(false);
  }, []);

  /**
   * Dev-only: capture the old hosted-LLM result for side-by-side comparison.
   * Not part of the product path and only reachable with ?geminiBaseline=1.
   */
  const runGeminiBaseline = async () => {
    if (!capturedImage) return;
    setBaselineLoading(true);
    try {
      const result = await analyze({
        data: {
          imageDataUrl: capturedImage,
          mediaKind: capturedVideo ? "video" : "photo",
          location: analysisLocation
            ? {
                lat: analysisLocation.lat,
                lng: analysisLocation.lng,
                address: analysisLocation.address,
              }
            : null,
        },
      });
      setGeminiBaseline(result);
    } catch (e) {
      console.error(e);
      toast.error(e instanceof Error ? e.message : "Gemini baseline failed");
    } finally {
      setBaselineLoading(false);
    }
  };

  const reset = () => {
    setCapturedImage(null);
    if (capturedVideo) URL.revokeObjectURL(capturedVideo);
    setCapturedVideo(null);
    setAnswers([]);
    setDetections([]);
    setAnalysisAt(null);
    setAnalysisLocation(null);
    setGeminiBaseline(null);
  };

  const downloadMedia = () => {
    if (capturedVideo) {
      const a = document.createElement("a");
      a.href = capturedVideo;
      a.download = `streetaudit-${Date.now()}.webm`;
      a.click();
    } else if (capturedImage) {
      const a = document.createElement("a");
      a.href = capturedImage;
      a.download = `streetaudit-${Date.now()}.jpg`;
      a.click();
    }
  };

  const sevColor = (s?: string) =>
    s === "high"
      ? "bg-destructive text-destructive-foreground"
      : s === "medium"
        ? "bg-amber-500 text-white"
        : "bg-emerald-600 text-white";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <MapPin className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight">{t.t("app.title")}</h1>
              <p className="text-[11px] text-muted-foreground leading-tight">
                {t.t("app.subtitle")}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <select
              aria-label={t.t("app.language")}
              value={locale}
              onChange={(e) => setLocale(e.target.value as Locale)}
              className="rounded-md border bg-background px-1.5 py-1 text-xs"
            >
              {LOCALES.map((l) => (
                <option key={l} value={l}>
                  {t.t(`app.locale.${l}`)}
                </option>
              ))}
            </select>
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                coords ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            <span className="text-muted-foreground">
              {coords ? `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}` : "Locating…"}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-4 pb-24">
        {!capturedImage && !capturedVideo ? (
          <>
            {/* Mode toggle */}
            <div className="mb-3 flex items-center gap-2">
              <div className="inline-flex rounded-full border p-1">
                <button
                  onClick={() => setMode("photo")}
                  disabled={isRecording}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition ${
                    mode === "photo"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  <Camera className="h-4 w-4" /> Photo
                </button>
                <button
                  onClick={() => setMode("video")}
                  disabled={isRecording}
                  className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition ${
                    mode === "video"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  <Video className="h-4 w-4" /> Video
                </button>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={isRecording}
                onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>

            {/* Live preview */}
            <div className="relative overflow-hidden rounded-2xl border bg-black aspect-[3/4] sm:aspect-video">
              <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
              {/* Location overlay preview (live) */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/55 px-3 py-2 text-white">
                <div className="text-[10px] font-bold tracking-wider text-amber-400">
                  STREETAUDIT
                </div>
                <div className="text-xs font-medium">
                  {coords
                    ? `GPS: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`
                    : "GPS: unavailable"}
                </div>
                {coords?.address && (
                  <div className="line-clamp-1 text-[11px] opacity-90">{coords.address}</div>
                )}
                <div className="text-[11px] opacity-90">{now.toLocaleString()}</div>
              </div>

              {isRecording && (
                <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-red-600 px-2.5 py-1 text-xs font-semibold text-white">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                  REC {String(Math.floor(recordSecs / 60)).padStart(2, "0")}:
                  {String(recordSecs % 60).padStart(2, "0")}
                </div>
              )}
              {!cameraReady && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-white">
                  <div className="flex flex-col items-center gap-2 text-sm">
                    <Loader2 className="h-6 w-6 animate-spin" />
                    Starting camera…
                  </div>
                </div>
              )}
            </div>

            {/* Capture controls */}
            <div className="mt-4 flex justify-center">
              {mode === "photo" ? (
                <button
                  onClick={capturePhoto}
                  disabled={!cameraReady}
                  aria-label="Capture photo"
                  className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-primary bg-background transition active:scale-95 disabled:opacity-50"
                >
                  <span className="h-14 w-14 rounded-full bg-primary" />
                </button>
              ) : !isRecording ? (
                <button
                  onClick={startRecording}
                  disabled={!cameraReady}
                  aria-label="Start recording"
                  className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-red-600 bg-background transition active:scale-95 disabled:opacity-50"
                >
                  <span className="h-14 w-14 rounded-full bg-red-600" />
                </button>
              ) : (
                <button
                  onClick={stopRecording}
                  aria-label="Stop recording"
                  className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-red-600 bg-background transition active:scale-95"
                >
                  <Square className="h-10 w-10 fill-red-600 text-red-600" />
                </button>
              )}
            </div>
            <p className="mt-3 text-center text-xs text-muted-foreground">
              Location & timestamp are stamped on your media. Max {MAX_VIDEO_MS / 1000}s for video.
            </p>
          </>
        ) : (
          <>
            {/* Preview captured */}
            <div className="overflow-hidden rounded-2xl border bg-black">
              {capturedVideo ? (
                <video src={capturedVideo} controls playsInline className="h-auto w-full" />
              ) : (
                <img src={capturedImage!} alt="Captured street scene" className="h-auto w-full" />
              )}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={reset} variant="outline" size="sm">
                <Camera className="mr-1.5 h-4 w-4" /> {t.t("ui.newCapture")}
              </Button>
              <Button onClick={downloadMedia} variant="outline" size="sm">
                <Download className="mr-1.5 h-4 w-4" /> {t.t("ui.download")}
              </Button>
              {report && !analyzing && (
                <>
                  <Button
                    size="sm"
                    onClick={async () => {
                      const res = await shareReport({
                        report,
                        location: analysisLocation
                          ? {
                              lat: analysisLocation.lat,
                              lng: analysisLocation.lng,
                              address: analysisLocation.address,
                            }
                          : null,
                        imageDataUrl: capturedImage,
                        videoUrl: capturedVideo,
                      });
                      if (res.ok) {
                        if (res.channel === "clipboard")
                          toast.success("Report copied to clipboard");
                        else if (res.channel === "native") toast.success("Shared");
                      } else if (res.error !== "cancelled") {
                        toast.error(res.error);
                      }
                    }}
                  >
                    <Share2 className="mr-1.5 h-4 w-4" /> {t.t("ui.share")}
                  </Button>
                  {geminiEnabled && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={runGeminiBaseline}
                      disabled={baselineLoading}
                    >
                      {baselineLoading ? (
                        <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                      ) : (
                        <RefreshCw className="mr-1.5 h-4 w-4" />
                      )}
                      {t.t("ui.geminiBaseline")}
                    </Button>
                  )}
                </>
              )}
            </div>

            {/* Deterministic report */}
            <div className="mt-4">
              {analyzing && (
                <Card className="flex items-center gap-3 p-4">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  <div>
                    <div className="text-sm font-semibold">{t.t("ui.analyzing")}</div>
                    <div className="text-xs text-muted-foreground">{t.t("ui.localNote")}</div>
                  </div>
                </Card>
              )}

              {report && (
                <div className="space-y-3">
                  <Card className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {t.t("ui.report")}
                        </div>
                        <h2 className="mt-0.5 text-lg font-bold">{t.t("ui.summary")}</h2>
                      </div>
                      <Badge className={sevColor(report.severity)}>
                        {t.t(`severity.${report.severity}`)}
                      </Badge>
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-foreground/90">
                      {report.summary}
                    </p>
                    {report.categories.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {report.categories.map((c) => (
                          <Badge key={c} variant="secondary" className="text-[11px]">
                            {c}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {analysisLocation && (
                      <div className="mt-3 flex flex-col gap-1 text-xs text-muted-foreground">
                        <div className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5" />
                          {analysisLocation.address ||
                            `${analysisLocation.lat.toFixed(6)}, ${analysisLocation.lng.toFixed(6)}`}
                        </div>
                        <a
                          href={`https://www.google.com/maps?q=${analysisLocation.lat},${analysisLocation.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex w-fit items-center gap-1 text-primary underline underline-offset-2 hover:opacity-80"
                        >
                          {t.t("ui.openMaps")} →
                        </a>
                      </div>
                    )}
                    <p className="mt-3 text-[11px] text-muted-foreground">
                      {detector.real ? t.t("ui.localNote") : t.t("ui.detectorStub")}
                    </p>
                  </Card>

                  {report.issues.length > 0 && (
                    <Card className="p-4">
                      <h3 className="mb-3 flex items-center gap-2 text-sm font-bold">
                        <AlertTriangle className="h-4 w-4 text-amber-500" /> {t.t("ui.issues")} (
                        {report.issues.length})
                      </h3>
                      <ul className="space-y-3">
                        {report.issues.map((iss, i) => (
                          <li key={i} className="rounded-lg border p-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="font-semibold text-sm">{iss.title}</div>
                              <Badge className={`${sevColor(iss.severity)} text-[10px]`}>
                                {t.t(`severity.${iss.severity}`)}
                              </Badge>
                            </div>
                            <div className="mt-0.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                              {iss.category}
                            </div>
                            <p className="mt-1.5 text-sm text-foreground/85">{iss.description}</p>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}

                  {report.recommendations.length > 0 && (
                    <Card className="p-4">
                      <h3 className="mb-2 flex items-center gap-2 text-sm font-bold">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />{" "}
                        {t.t("ui.recommendations")}
                      </h3>
                      <ul className="list-disc space-y-1 pl-5 text-sm">
                        {report.recommendations.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </Card>
                  )}
                </div>
              )}

              {capturedImage && !analyzing && (
                <>
                  <p className="mt-4 text-xs text-muted-foreground">{t.t("ui.checklistHint")}</p>
                  <ChecklistPanel locale={locale} answers={answers} onChange={setAnswers} />
                </>
              )}

              {geminiEnabled && geminiBaseline && (
                <Card className="mt-4 border-dashed p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {t.t("ui.geminiBaseline")}
                  </div>
                  <p className="mt-1 text-sm">{geminiBaseline.summary}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {geminiBaseline.severity.toUpperCase()} · {geminiBaseline.issues.length} issues
                  </p>
                </Card>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
