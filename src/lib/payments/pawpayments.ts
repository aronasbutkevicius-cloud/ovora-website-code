import { getSiteUrl } from "@/lib/site";

export const PAWPAYMENTS_API_BASE = "https://api.pawpayments.com/api/v2";
export const PAWPAYMENTS_WEBHOOK_PATH = "/api/webhooks/pawpayments";

export type PawInvoicePayload = {
  amount: string;
  fiat_currency: "USD";
  billing_type: "STATIC";
  extra: string;
  notify_url: string;
  on_paid_url: string;
  on_cancel_url: string;
  title: string;
  description: string;
  metadata: {
    order_id: string;
  };
};

export type PawInvoice = {
  order_id: string;
  payment_url: string;
  status: string;
  extra?: string | null;
  billing_type?: string;
  fiat_currency?: string;
  fiat_amount?: number | string | null;
  initial_fiat_amount?: number | string | null;
  metadata?: Record<string, unknown> | null;
  payment_url_expires_at?: number | null;
  expires_at?: number | null;
};

export class PawPaymentsError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 502, code = "PAWPAYMENTS_ERROR") {
    super(message);
    this.name = "PawPaymentsError";
    this.status = status;
    this.code = code;
  }
}

export function getPawPaymentsApiKey(): string | null {
  const key = process.env.PAWPAYMENTS_API_KEY?.trim();
  return key ? key : null;
}

export function pawPaymentsConfigured(): boolean {
  return Boolean(getPawPaymentsApiKey());
}

export function formatUsdAmount(cents: number): string {
  if (!Number.isInteger(cents) || cents <= 0) {
    throw new PawPaymentsError("Order total must be a positive amount.", 400, "INVALID_AMOUNT");
  }
  return (cents / 100).toFixed(2);
}

export function checkoutReturnUrls(orderId: string, siteUrl = getSiteUrl()) {
  const origin = siteUrl.replace(/\/+$/, "");
  const encoded = encodeURIComponent(orderId);
  return {
    notifyUrl: `${origin}${PAWPAYMENTS_WEBHOOK_PATH}`,
    onPaidUrl: `${origin}/checkout/success?orderId=${encoded}`,
    onCancelUrl: `${origin}/checkout/cancel?orderId=${encoded}`,
  };
}

export function buildInvoicePayload(input: {
  orderId: string;
  totalCents: number;
  siteUrl?: string;
}): PawInvoicePayload {
  const urls = checkoutReturnUrls(input.orderId, input.siteUrl);
  return {
    amount: formatUsdAmount(input.totalCents),
    fiat_currency: "USD",
    billing_type: "STATIC",
    extra: input.orderId,
    notify_url: urls.notifyUrl,
    on_paid_url: urls.onPaidUrl,
    on_cancel_url: urls.onCancelUrl,
    title: "Ovora Labs order",
    description: `Ovora Labs research order ${input.orderId}`,
    metadata: { order_id: input.orderId },
  };
}

type PawEnvelope<T> = {
  ok?: boolean;
  result?: T;
  error?: { code?: string; message?: string };
};

async function pawRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const apiKey = getPawPaymentsApiKey();
  if (!apiKey) {
    throw new PawPaymentsError(
      "Payment processing is not configured in this environment.",
      503,
      "PAWPAYMENTS_UNCONFIGURED",
    );
  }

  let response: Response;
  try {
    response = await fetch(`${PAWPAYMENTS_API_BASE}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new PawPaymentsError("The payment provider could not be reached.", 502, "PAWPAYMENTS_UNREACHABLE");
  }

  const body = (await response.json().catch(() => null)) as PawEnvelope<T> | null;
  if (!response.ok || !body?.ok || !body.result) {
    throw new PawPaymentsError(
      "The payment invoice could not be created. Nothing was charged.",
      502,
      body?.error?.code || "PAWPAYMENTS_ERROR",
    );
  }
  return body.result;
}

export function customerPaymentError(error: unknown): { message: string; status: number } {
  if (error instanceof PawPaymentsError) {
    if (error.code === "PAWPAYMENTS_UNCONFIGURED") {
      return { message: error.message, status: 503 };
    }
    if (error.code === "ALREADY_PAID" || error.code === "NOT_PAYABLE") {
      return { message: error.message, status: error.status };
    }
    return {
      message: "The payment invoice could not be created. Nothing was charged.",
      status: 502,
    };
  }
  return {
    message: "The payment invoice could not be created. Nothing was charged.",
    status: 502,
  };
}

export async function createInvoice(input: {
  orderId: string;
  totalCents: number;
  siteUrl?: string;
}): Promise<PawInvoice> {
  const payload = buildInvoicePayload(input);
  const invoice = await pawRequest<PawInvoice>("/invoices", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (!invoice.payment_url || !invoice.order_id) {
    throw new PawPaymentsError("The payment provider did not return a checkout URL.", 502, "MISSING_PAYMENT_URL");
  }
  return invoice;
}

export async function getInvoice(invoiceId: string): Promise<PawInvoice> {
  return pawRequest<PawInvoice>(`/invoices/${encodeURIComponent(invoiceId)}`, {
    method: "GET",
  });
}
