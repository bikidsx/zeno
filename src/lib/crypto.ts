import crypto from "node:crypto";

/**
 * Authenticated encryption for secrets at rest (provider API keys, GitHub tokens).
 * AES-256-GCM. Key comes from E2E_ENCRYPTION_KEY (base64-encoded 32 bytes).
 *
 * Stored format (base64): [12-byte IV][16-byte auth tag][ciphertext].
 * Never log decrypted values; reference secrets by name, not value.
 */

const IV_LEN = 12;
const TAG_LEN = 16;

function getKey(): Buffer {
  const raw = process.env.E2E_ENCRYPTION_KEY;
  if (!raw) {
    throw new Error(
      "E2E_ENCRYPTION_KEY is not set. Generate one with: openssl rand -base64 32"
    );
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) {
    throw new Error(
      "E2E_ENCRYPTION_KEY must decode to 32 bytes (use: openssl rand -base64 32)."
    );
  }
  return key;
}

export function encryptSecret(plaintext: string): string {
  const key = getKey();
  const iv = crypto.randomBytes(IV_LEN);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString("base64");
}

export function decryptSecret(encoded: string): string {
  const key = getKey();
  const data = Buffer.from(encoded, "base64");
  const iv = data.subarray(0, IV_LEN);
  const tag = data.subarray(IV_LEN, IV_LEN + TAG_LEN);
  const ciphertext = data.subarray(IV_LEN + TAG_LEN);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}

/** Mask a secret for display, e.g. "sk-…5678". Safe for logs/UI. */
export function maskSecret(value: string): string {
  if (!value) return "";
  if (value.length <= 8) return "•".repeat(value.length);
  return `${value.slice(0, 3)}…${value.slice(-4)}`;
}
