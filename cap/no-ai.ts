/**
 * Offline-build stub that replaces `src/lib/analyze.functions.ts` in the APK
 * bundle (see vite.cap.config.ts alias order).
 *
 * In the web build that module is a TanStack Start server function which POSTs
 * the photo to a hosted AI gateway. Inside the packaged app there is no server
 * and no hosted AI, so the module is swapped for this stub at build time. That
 * keeps the endpoint URL, the model name and the whole prompt out of the APK
 * bytes — the claim "photos never leave this device" is then verifiable by
 * grepping the bundle, not just by reading the code.
 *
 * The real module is untouched for the web build.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

export const analyzeMedia: any = async (..._args: any[]): Promise<any> => {
  throw new Error("Offline build: hosted AI analysis is not compiled into this app.");
};

export default analyzeMedia;
