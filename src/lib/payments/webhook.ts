import { createHmac, timingSafeEqual } from "node:crypto";

export type PawWebhookPayload = {
  order_id?: string;
  external_id?: string;
  extra?: string | null;
  status?: string;
  billing_type?: string;
  payment_url?: string | null;
  initial_fiat_amount?: number | string | null;
  fiat_amount?: number | string | null;
  metadata?: Record<string, unknown> | null;
  permanent_address_id?: string | null;
  sandbox?: boolean;
};

export function signPawWebhookBody(rawBody: string | Buffer, apiKey: string): string {
  return createHmac("sha256", apiKey).update(rawBody).digest("hex");
}

export function verifyPawSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null | undefined,
  apiKey: string,
): boolean {
  if (!apiKey || !signatureHeader) return false;
  const provided = signatureHeader.trim();
  if (!provided) return false;

  const expected = signPawWebhookBody(rawBody, apiKey);
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

export function parsePawWebhookPayload(rawBody: string | Buffer): PawWebhookPayload | null {
  try {
    const parsed = JSON.parse(typeof rawBody === "string" ? rawBody : rawBody.toString("utf8")) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as PawWebhookPayload;
  } catch {
    return null;
  }
}

export function orderIdFromWebhook(payload: PawWebhookPayload): string | null {
  const extra = typeof payload.extra === "string" ? payload.extra.trim() : "";
  if (extra) return extra;
  const metadataId =
    payload.metadata && typeof payload.metadata.order_id === "string"
      ? payload.metadata.order_id.trim()
      : "";
  return metadataId || null;
}
