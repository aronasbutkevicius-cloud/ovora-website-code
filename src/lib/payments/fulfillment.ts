import {
  applyOrderPaymentUpdate,
  findOrderById,
  findOrderByPawInvoiceId,
  type StoredOrder,
} from "@/lib/auth/accounts";
import { getInvoice, pawPaymentsConfigured, type PawInvoice } from "@/lib/payments/pawpayments";
import {
  invoiceAmountMatchesOrder,
  isPaidOrderStatus,
  isRefundOrderStatus,
  mapInvoiceStatusToOrderStatus,
  nextOrderStatus,
} from "@/lib/payments/status";
import { orderIdFromWebhook, type PawWebhookPayload } from "@/lib/payments/webhook";

export async function applyInvoiceSnapshot(
  snapshot: {
    invoiceId: string;
    invoiceStatus: string;
    extra?: string | null;
    metadata?: Record<string, unknown> | null;
    paymentUrl?: string | null;
    initialFiatAmount?: unknown;
    fiatAmount?: unknown;
  },
): Promise<"updated" | "ignored" | "missing" | "amount_mismatch"> {
  const orderId =
    orderIdFromWebhook({
      extra: snapshot.extra,
      metadata: snapshot.metadata ?? undefined,
    }) ?? null;

  const order =
    (orderId ? await findOrderById(orderId) : null) ??
    (await findOrderByPawInvoiceId(snapshot.invoiceId));
  if (!order) return "missing";

  if (order.status === "refunded") return "ignored";
  if (isPaidOrderStatus(order.status)) {
    const mapped = mapInvoiceStatusToOrderStatus(snapshot.invoiceStatus);
    if (!mapped || !isRefundOrderStatus(mapped)) return "ignored";
  }

  const mappedPaid = snapshot.invoiceStatus === "success" || snapshot.invoiceStatus === "paid_over";
  if (
    mappedPaid &&
    !invoiceAmountMatchesOrder({
      invoiceStatus: snapshot.invoiceStatus,
      orderTotalCents: order.totalCents,
      initialFiatAmount: snapshot.initialFiatAmount,
      fiatAmount: snapshot.fiatAmount,
    })
  ) {
    return "amount_mismatch";
  }

  const nextStatus = nextOrderStatus(order.status, snapshot.invoiceStatus);
  const paymentUrl = snapshot.paymentUrl?.trim() || order.pawPaymentUrl;
  const invoiceChanged = order.pawInvoiceId !== snapshot.invoiceId;
  const statusChanged = Boolean(nextStatus);
  const urlChanged = Boolean(paymentUrl && paymentUrl !== order.pawPaymentUrl);

  if (!statusChanged && !invoiceChanged && !urlChanged && order.pawStatus === snapshot.invoiceStatus) {
    return "ignored";
  }

  await applyOrderPaymentUpdate({
    orderId: order.id,
    status: nextStatus ?? order.status,
    pawInvoiceId: snapshot.invoiceId,
    pawPaymentUrl: paymentUrl,
    pawStatus: snapshot.invoiceStatus,
    paidAt:
      (nextStatus && isPaidOrderStatus(nextStatus)) || isPaidOrderStatus(order.status)
        ? order.paidAt ?? new Date().toISOString()
        : order.paidAt,
  });
  return "updated";
}

export async function applyWebhookPayload(payload: PawWebhookPayload) {
  if (payload.permanent_address_id) return "ignored" as const;
  const invoiceId = typeof payload.order_id === "string" ? payload.order_id.trim() : "";
  const invoiceStatus = typeof payload.status === "string" ? payload.status.trim() : "";
  if (!invoiceId || !invoiceStatus) return "ignored" as const;
  return applyInvoiceSnapshot({
    invoiceId,
    invoiceStatus,
    extra: payload.extra,
    metadata: payload.metadata ?? null,
    paymentUrl: payload.payment_url,
    initialFiatAmount: payload.initial_fiat_amount,
    fiatAmount: payload.fiat_amount,
  });
}

export async function refreshOrderFromPaw(order: StoredOrder): Promise<StoredOrder> {
  if (!pawPaymentsConfigured() || !order.pawInvoiceId) return order;
  if (isPaidOrderStatus(order.status) || order.status === "refunded") return order;
  try {
    const invoice: PawInvoice = await getInvoice(order.pawInvoiceId);
    await applyInvoiceSnapshot({
      invoiceId: invoice.order_id,
      invoiceStatus: invoice.status,
      extra: invoice.extra ?? order.id,
      metadata: invoice.metadata ?? { order_id: order.id },
      paymentUrl: invoice.payment_url || order.pawPaymentUrl,
      initialFiatAmount: invoice.initial_fiat_amount,
      fiatAmount: invoice.fiat_amount,
    });
    return (await findOrderById(order.id)) ?? order;
  } catch {
    return order;
  }
}
