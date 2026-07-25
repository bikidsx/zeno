import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * S3-compatible object storage (see plan.md persistence model).
 * Defaults to the local MinIO container; point at real AWS S3 via env.
 *
 * Used for:
 *  - run artifacts (Playwright traces, videos, screenshots, HTML reports)
 *  - WIP working-tree snapshots (safety net before ephemeral-sandbox teardown)
 *
 * Durability of the *specs themselves* is Git (push to branch) — not S3.
 */

function bucket(): string {
  return process.env.S3_BUCKET || "e2e-artifacts";
}

const g = globalThis as unknown as { __e2eS3?: S3Client };

function client(): S3Client {
  if (g.__e2eS3) return g.__e2eS3;
  const endpoint = process.env.S3_ENDPOINT || undefined;
  g.__e2eS3 = new S3Client({
    region: process.env.S3_REGION || "us-east-1",
    endpoint,
    // MinIO / most S3-compatible stores need path-style addressing.
    forcePathStyle: Boolean(endpoint),
    credentials:
      process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY
        ? {
            accessKeyId: process.env.S3_ACCESS_KEY,
            secretAccessKey: process.env.S3_SECRET_KEY,
          }
        : undefined,
  });
  return g.__e2eS3;
}

let bucketReady: Promise<void> | null = null;

/** Create the bucket if it doesn't exist (idempotent, memoized). */
export function ensureBucket(): Promise<void> {
  if (bucketReady) return bucketReady;
  bucketReady = (async () => {
    const s3 = client();
    const Bucket = bucket();
    try {
      await s3.send(new HeadBucketCommand({ Bucket }));
    } catch {
      try {
        await s3.send(new CreateBucketCommand({ Bucket }));
      } catch (e) {
        // Reset so a later call can retry (e.g. transient startup races).
        bucketReady = null;
        throw e;
      }
    }
  })();
  return bucketReady;
}

export async function putObject(
  key: string,
  body: Buffer | Uint8Array | string,
  contentType?: string
): Promise<{ key: string }> {
  await ensureBucket();
  await client().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  );
  return { key };
}

export async function getObject(key: string): Promise<Buffer> {
  await ensureBucket();
  const res = await client().send(
    new GetObjectCommand({ Bucket: bucket(), Key: key })
  );
  const bytes = await res.Body!.transformToByteArray();
  return Buffer.from(bytes);
}

/** Time-limited download URL (for serving artifacts to the browser). */
export async function presignGet(
  key: string,
  expiresInSeconds = 3600
): Promise<string> {
  await ensureBucket();
  return getSignedUrl(
    client(),
    new GetObjectCommand({ Bucket: bucket(), Key: key }),
    { expiresIn: expiresInSeconds }
  );
}

// ── Key helpers (stable layout) ──────────────────────────────────────────────
export const keys = {
  artifact: (userId: string, projectId: string, runId: string, file: string) =>
    `artifacts/${userId}/${projectId}/${runId}/${file}`,
  wipSnapshot: (userId: string, projectId: string, branch: string) =>
    `wip/${userId}/${projectId}/${encodeURIComponent(branch)}.tar.gz`,
};
