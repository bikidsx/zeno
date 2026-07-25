import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { pool } from "@/db/client";

/**
 * Better Auth server (see plan.md §M8).
 * Uses the shared Postgres pool directly (built-in migrator manages auth tables).
 * GitHub OAuth doubles as the repo connection — we request `repo` scope so the
 * stored access token can clone/push on the user's behalf later.
 */

const githubConfigured =
  !!process.env.GITHUB_CLIENT_ID && !!process.env.GITHUB_CLIENT_SECRET;

export const auth = betterAuth({
  appName: "e2e",
  database: pool,

  emailAndPassword: {
    enabled: true,
    // Keep sign-up frictionless for self-hosting; verification can be added later.
    requireEmailVerification: false,
    minPasswordLength: 8,
  },

  socialProviders: githubConfigured
    ? {
        github: {
          clientId: process.env.GITHUB_CLIENT_ID as string,
          clientSecret: process.env.GITHUB_CLIENT_SECRET as string,
          // `repo` for private-repo clone/push; user info for display.
          scope: ["read:user", "user:email", "repo"],
        },
      }
    : undefined,

  account: {
    accountLinking: {
      // Link a GitHub sign-in to an existing account with the same email.
      // GitHub is trusted (verified emails); and we don't require the *local*
      // account's email to be verified (email verification is disabled here).
      enabled: true,
      trustedProviders: ["github"],
      requireLocalEmailVerified: false,
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh daily
  },

  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
  },

  advanced: {
    useSecureCookies: process.env.NODE_ENV === "production",
  },

  trustedOrigins: [process.env.BETTER_AUTH_URL || "http://localhost:3000"],

  // Must be last — bridges Set-Cookie for Next.js server actions/components.
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
