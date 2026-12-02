import NextAuth, { type NextAuthConfig } from "next-auth";
import type { Provider } from "next-auth/providers";
import Google from "next-auth/providers/google";
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id";
import Nodemailer from "next-auth/providers/nodemailer";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { createTransport } from "nodemailer";
import { APP_NAME } from "@/config/app";
import { getDb } from "@/server/db";
import { accounts, sessions, users, verificationTokens } from "@/server/db/schema";

/**
 * Authentication via Auth.js (SPEC §4, §16): Google, Microsoft and email magic
 * links. Each provider is enabled only when its environment variables are set.
 * Without SMTP in development, magic links are printed to the server log.
 */

export interface ProviderInfo {
  id: "google" | "microsoft-entra-id" | "nodemailer";
  name: string;
}

const smtpConfigured = () => !!process.env.SMTP_HOST;
const devMailFallback = () => !smtpConfigured() && process.env.NODE_ENV !== "production";

export function enabledProviders(): ProviderInfo[] {
  const list: ProviderInfo[] = [];
  if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) list.push({ id: "google", name: "Google" });
  if (process.env.AUTH_MICROSOFT_ENTRA_ID_ID && process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET) {
    list.push({ id: "microsoft-entra-id", name: "Microsoft" });
  }
  if (smtpConfigured() || devMailFallback()) list.push({ id: "nodemailer", name: "E-Mail" });
  return list;
}

function mailText(url: string) {
  return `Hallo!\n\nMit diesem Link meldest du dich bei ${APP_NAME} an:\n${url}\n\nDer Link ist 24 Stunden gültig. Wenn du die Anmeldung nicht angefordert hast, kannst du diese E-Mail ignorieren.\n`;
}

function mailHtml(url: string) {
  const escaped = url.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  return `<!doctype html><html lang="de"><body style="font-family:system-ui,sans-serif;background:#f6f7f9;padding:24px">
<div style="max-width:420px;margin:auto;background:#fff;border-radius:12px;padding:24px">
<h1 style="font-size:20px;margin:0 0 12px">Anmeldung bei ${APP_NAME}</h1>
<p>Tippe auf den Button, um dich anzumelden.</p>
<p><a href="${escaped}" style="display:inline-block;background:#0f766e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">Jetzt anmelden</a></p>
<p style="color:#666;font-size:13px">Der Link ist 24 Stunden gültig. Wenn du die Anmeldung nicht angefordert hast, kannst du diese E-Mail ignorieren.</p>
</div></body></html>`;
}

function buildProviders(): Provider[] {
  const providers: Provider[] = [];
  const enabled = new Set(enabledProviders().map((p) => p.id));
  if (enabled.has("google")) providers.push(Google({ allowDangerousEmailAccountLinking: true }));
  if (enabled.has("microsoft-entra-id")) providers.push(MicrosoftEntraID({ allowDangerousEmailAccountLinking: true }));
  if (enabled.has("nodemailer")) {
    providers.push(
      Nodemailer({
        server: {
          host: process.env.SMTP_HOST || "localhost",
          port: Number(process.env.SMTP_PORT || 587),
          auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
        },
        from: process.env.SMTP_FROM || `${APP_NAME} <no-reply@localhost>`,
        async sendVerificationRequest({ identifier, url, provider }) {
          if (devMailFallback()) {
            console.info(`\n[auth] Magic link for ${identifier}:\n${url}\n`);
            return;
          }
          const transport = createTransport(provider.server);
          await transport.sendMail({
            to: identifier,
            from: provider.from,
            subject: `Anmeldung bei ${APP_NAME}`,
            text: mailText(url),
            html: mailHtml(url),
          });
        },
      }),
    );
  }
  return providers;
}

export const { handlers, auth, signIn, signOut } = NextAuth((): NextAuthConfig => ({
  adapter: DrizzleAdapter(getDb(), {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  session: { strategy: "database" },
  providers: buildProviders(),
  pages: { signIn: "/login", verifyRequest: "/login/check-email", error: "/login" },
  trustHost: true,
  callbacks: {
    session({ session, user }) {
      session.user.id = user.id;
      return session;
    },
  },
}));
