import type { OrderStatus } from "@/lib/auth/accounts";

/** Invoice statuses documented for PawPayments v2 list/get/webhook payloads. */
export const PAW_INVOICE_STATUSES = [
  "created",
  "waiting",
  "confirming",
  "partially_paid",
  "success",
  "paid_over",
  "failed",
  "expired",
  "cancelled",
  "high_risk",
  "refunding",
  "refunded",
  "refund_failed_needs_review",
] as const;

export type PawInvoiceStatus = (typeof PAW_INVOICE_STATUSES)[number];

const PAID_STATUSES: ReadonlySet<OrderStatus> = new Set(["paid"]);
const REFUND_STATUSES: ReadonlySet<OrderStatus> = new Set([
  "refunding",
  "refunded",
  "refund_failed",
]);
const TERMINAL_UNPAID: ReadonlySet<OrderStatus> = new Set([
  "payment_failed",
  "cancelled",
]);

export function isPawInvoiceStatus(value: string): value is PawInvoiceStatus {
  return (PAW_INVOICE_STATUSES as readonly string[]).includes(value);
}

export function isPaidOrderStatus(status: OrderStatus): boolean {
  return PAID_STATUSES.has(status);
}

export function isRefundOrderStatus(status: OrderStatus): boolean {
  return REFUND_STATUSES.has(status);
}

export function canRetryPayment(status: OrderStatus): boolean {
  return (
    status === "payment_pending" ||
    status === "confirming" ||
    status === "partially_paid" ||
    status === "payment_failed" ||
    status === "cancelled"
  );
}

export function mapInvoiceStatusToOrderStatus(invoiceStatus: string): OrderStatus | null {
  switch (invoiceStatus) {
    case "created":
    case "waiting":
      return "payment_pending";
    case "confirming":
      return "confirming";
    case "partially_paid":
      return "partially_paid";
    case "success":
    case "paid_over":
      return "paid";
    case "failed":
    case "high_risk":
      return "payment_failed";
    case "expired":
    case "cancelled":
      return "cancelled";
    case "refunding":
      return "refunding";
    case "refunded":
      return "refunded";
    case "refund_failed_needs_review":
      return "refund_failed";
    default:
      return null;
  }
}

/**
 * Apply a PawPayments invoice status to the stored order status.
 * Paid orders stay paid unless a refund transition arrives. Duplicate
 * deliveries of the same status are ignored.
 */
export function nextOrderStatus(
  current: OrderStatus,
  invoiceStatus: string,
): OrderStatus | null {
  const mapped = mapInvoiceStatusToOrderStatus(invoiceStatus);
  if (!mapped || mapped === current) return null;

  if (current === "refunded") return null;

  if (current === "paid") {
    return isRefundOrderStatus(mapped) ? mapped : null;
  }

  if (current === "refunding" || current === "refund_failed") {
    return isRefundOrderStatus(mapped) ? mapped : null;
  }

  if (TERMINAL_UNPAID.has(current) && mapped !== "paid" && !isRefundOrderStatus(mapped)) {
    // A later invoice on the same order can still succeed after cancel/fail.
    if (mapped === "payment_pending" || mapped === "confirming" || mapped === "partially_paid") {
      return mapped;
    }
    return mapped === current ? null : mapped;
  }

  // Do not let an earlier confirming/partially_paid snapshot undo a later paid state.
  // Paid is handled above. Ignore a created/waiting snapshot after payment started.
  if (
    (current === "confirming" || current === "partially_paid") &&
    mapped === "payment_pending"
  ) {
    return null;
  }

  return mapped;
}

export function fiatAmountToCents(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(value * 100);
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return Math.round(parsed * 100);
  }
  return null;
}

/**
 * STATIC invoices should settle against initial_fiat_amount, the amount the
 * invoice was issued for. paid_over may credit more than that amount.
 */
export function invoiceAmountMatchesOrder(input: {
  invoiceStatus: string;
  orderTotalCents: number;
  initialFiatAmount?: unknown;
  fiatAmount?: unknown;
}): boolean {
  const issued = fiatAmountToCents(input.initialFiatAmount);
  const settled = fiatAmountToCents(input.fiatAmount);
  if (input.invoiceStatus === "paid_over") {
    const paid = Math.max(issued ?? 0, settled ?? 0);
    return paid === 0 || paid + 1 >= input.orderTotalCents;
  }
  if (issued != null) return issued === input.orderTotalCents;
  if (settled != null) return Math.abs(settled - input.orderTotalCents) <= 1;
  return true;
}
