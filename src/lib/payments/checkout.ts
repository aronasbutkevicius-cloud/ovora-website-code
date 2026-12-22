import {
  applyOrderPaymentUpdate,
  findOrderById,
  type StoredOrder,
} from "@/lib/auth/accounts";
import { createInvoice, PawPaymentsError } from "@/lib/payments/pawpayments";
import { canRetryPayment, isPaidOrderStatus } from "@/lib/payments/status";

export function publicOrder(order: StoredOrder) {
  return {
    orderId: order.id,
    status: order.status,
    subtotalCents: order.subtotalCents,
    discountCents: order.discountCents,
    shippingCents: order.shippingCents,
    totalCents: order.totalCents,
    discountApplied: order.discountCents > 0,
    paidAt: order.paidAt,
    pawStatus: order.pawStatus,
    paymentUrl:
      canRetryPayment(order.status) && order.pawPaymentUrl ? order.pawPaymentUrl : null,
  };
}

export async function startHostedCheckout(order: StoredOrder): Promise<{
  order: StoredOrder;
  paymentUrl: string;
}> {
  if (isPaidOrderStatus(order.status)) {
    throw new PawPaymentsError("This order is already paid.", 409, "ALREADY_PAID");
  }
  if (!canRetryPayment(order.status) && order.status !== "refund_failed") {
    throw new PawPaymentsError("This order cannot accept another payment.", 409, "NOT_PAYABLE");
  }

  // STATIC underpayments stay open on the same hosted invoice. Reuse the exact
  // payment_url PawPayments returned instead of creating a second invoice.
  if (
    order.pawPaymentUrl &&
    (order.status === "payment_pending" ||
      order.status === "confirming" ||
      order.status === "partially_paid")
  ) {
    return { order, paymentUrl: order.pawPaymentUrl };
  }

  const invoice = await createInvoice({
    orderId: order.id,
    totalCents: order.totalCents,
  });
  const updated =
    (await applyOrderPaymentUpdate({
      orderId: order.id,
      status: "payment_pending",
      pawInvoiceId: invoice.order_id,
      pawPaymentUrl: invoice.payment_url,
      pawStatus: invoice.status,
      paidAt: order.paidAt,
    })) ?? (await findOrderById(order.id));

  return {
    order: updated ?? {
      ...order,
      pawInvoiceId: invoice.order_id,
      pawPaymentUrl: invoice.payment_url,
      pawStatus: invoice.status,
    },
    paymentUrl: invoice.payment_url,
  };
}
