// Social sharing module — shares AI report, media, and Google Maps link together.

export type ShareReport = {
  summary: string;
  severity: string;
  categories: string[];
  issues: { title: string; category: string; severity: string; description: string }[];
  recommendations: string[];
};

export type ShareLocation = {
  lat: number;
  lng: number;
  address?: string;
} | null;

export type SharePayload = {
  report: ShareReport;
  location: ShareLocation;
  imageDataUrl: string | null;
  videoUrl: string | null; // object URL (blob:)
};

export const mapsLink = (loc: NonNullable<ShareLocation>) =>
  `https://www.google.com/maps?q=${loc.lat},${loc.lng}`;

export function buildShareText({ report, location }: SharePayload): string {
  const lines: string[] = [];
  lines.push(`🚧 StreetAudit Report — ${report.severity.toUpperCase()} severity`);
  lines.push("");
  lines.push(report.summary);

  if (report.categories.length) {
    lines.push("");
    lines.push(`Categories: ${report.categories.join(", ")}`);
  }

  if (report.issues.length) {
    lines.push("");
    lines.push("Issues detected:");
    report.issues.slice(0, 5).forEach((i) => {
      lines.push(`• [${i.severity.toUpperCase()}] ${i.title} — ${i.description}`);
    });
  }

  if (report.recommendations.length) {
    lines.push("");
    lines.push("Recommendations:");
    report.recommendations.slice(0, 5).forEach((r) => lines.push(`• ${r}`));
  }

  if (location) {
    lines.push("");
    lines.push(`📍 ${location.address || `${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}`}`);
    lines.push(`🗺️ ${mapsLink(location)}`);
  }

  lines.push("");
  lines.push("— Shared via StreetAudit");
  return lines.join("\n");
}

async function dataUrlToFile(dataUrl: string, filename: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], filename, { type: blob.type || "image/jpeg" });
}

async function objectUrlToFile(url: string, filename: string): Promise<File> {
  const res = await fetch(url);
  const blob = await res.blob();
  return new File([blob], filename, { type: blob.type || "video/webm" });
}

export async function shareReport(payload: SharePayload): Promise<
  { ok: true; channel: "native" | "clipboard" | "download" } | { ok: false; error: string }
> {
  const text = buildShareText(payload);
  const title = `StreetAudit — ${payload.report.severity.toUpperCase()} severity`;
  const url = payload.location ? mapsLink(payload.location) : undefined;

  // Try native Web Share with files
  try {
    const files: File[] = [];
    if (payload.videoUrl) {
      files.push(await objectUrlToFile(payload.videoUrl, `streetaudit-${Date.now()}.webm`));
    } else if (payload.imageDataUrl) {
      files.push(await dataUrlToFile(payload.imageDataUrl, `streetaudit-${Date.now()}.jpg`));
    }

    const nav = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean;
      share?: (data: ShareData) => Promise<void>;
    };

    if (nav.share) {
      const shareData: ShareData = { title, text, url };
      if (files.length && nav.canShare?.({ files })) {
        (shareData as ShareData & { files?: File[] }).files = files;
      }
      await nav.share(shareData);
      return { ok: true, channel: "native" };
    }
  } catch (e) {
    // User cancelled or share failed — fall through to clipboard
    if (e instanceof DOMException && e.name === "AbortError") {
      return { ok: false, error: "cancelled" };
    }
  }

  // Clipboard fallback
  try {
    const clipText = url ? `${text}` : text;
    await navigator.clipboard.writeText(clipText);
    return { ok: true, channel: "clipboard" };
  } catch {
    return { ok: false, error: "Sharing not supported on this device" };
  }
}
