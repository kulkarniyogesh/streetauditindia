/**
 * Client shim that replaces `@tanstack/react-start` in the OFFLINE (Capacitor /
 * APK) bundle. Wired through `resolve.alias` in vite.cap.config.ts.
 *
 * Why this exists: the packaged app has no server, so a server function can
 * never run. Rather than leaving a call that would fail at runtime — or worse,
 * silently reach the network — the APK build makes the hosted-AI path
 * structurally impossible. There is no fetch and no API key anywhere in the
 * packaged bundle.
 *
 * The real server functions remain untouched for the web build.
 */
const OFFLINE_MESSAGE =
  "Offline build: hosted AI analysis is not available in the packaged app. Reports are generated on this device.";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Stands in for `createServerFn({ method })`. Returns the same chainable shape
 * (`.inputValidator().handler()`) so server-function modules still parse, but
 * every invocation throws instead of performing a request.
 */
export function createServerFn(_opts?: any): any {
  const notAvailable = async (..._args: any[]): Promise<any> => {
    throw new Error(OFFLINE_MESSAGE);
  };
  const builder: any = {
    inputValidator: () => builder,
    validator: () => builder,
    server: () => builder,
    handler: () => notAvailable,
  };
  return builder;
}

/**
 * Stands in for `useServerFn(fn)`. Returns a callable that always rejects with
 * a clear message so the UI shows an honest error rather than a network attempt.
 */
export function useServerFn<T>(_fn: any): T {
  return (async (..._args: any[]): Promise<any> => {
    throw new Error(OFFLINE_MESSAGE);
  }) as unknown as T;
}

export function createMiddleware(): any {
  throw new Error(OFFLINE_MESSAGE);
}

export function createStart(): any {
  throw new Error(OFFLINE_MESSAGE);
}

export const OFFLINE = OFFLINE_MESSAGE;
