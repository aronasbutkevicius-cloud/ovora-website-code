import { NextResponse } from "next/server";
import { applyWebhookPayload } from "@/lib/payments/fulfillment";
import { getPawPaymentsApiKey } from "@/lib/payments/pawpayments";
import { parsePawWebhookPayload, verifyPawSignature } from "@/lib/payments/webhook";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const apiKey = getPawPaymentsApiKey();
  if (!apiKey) {
    return NextResponse.json(
      { error: "Payment webhook is not configured." },
      { status: 503 },
    );
  }

  const rawBody = Buffer.from(await request.arrayBuffer());
  const signature = request.headers.get("x-paw-signature");
  if (!verifyPawSignature(rawBody, signature, apiKey)) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }

  const payload = parsePawWebhookPayload(rawBody);
  if (!payload) {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  try {
    const result = await applyWebhookPayload(payload);
    if (result === "missing") {
      // Retry later in case the invoice webhook arrived before the order write finished.
      return NextResponse.json({ error: "Order not found." }, { status: 503 });
    }
    if (result === "amount_mismatch") {
      return NextResponse.json({ error: "Invoice amount does not match the order." }, { status: 409 });
    }
    return NextResponse.json({ ok: true, result });
  } catch {
    return NextResponse.json({ error: "Webhook could not be processed." }, { status: 500 });
  }
}
