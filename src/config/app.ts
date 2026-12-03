/** Central app configuration. The final app name is still open (SPEC §18). */
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "Putzplan";

/** Release version, set by the image build (`APP_VERSION` build arg). Read at runtime. */
export function appVersion(): string {
  return process.env.APP_VERSION || "dev";
}
