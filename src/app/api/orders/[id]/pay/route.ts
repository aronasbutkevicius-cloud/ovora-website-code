import { NextResponse } from "next/server";
import { findOrderById } from "@/lib/auth/accounts";
import { getSession } from "@/lib/auth/session";
import { publicOrder, startHostedCheckout } from "@/lib/payments/checkout";
import { refreshOrderFromPaw } from "@/lib/payments/fulfillment";
import { customerPaymentError, pawPaymentsConfigured } from "@/lib/payments/pawpayments";
import { isPaidOrderStatus } from "@/lib/payments/status";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  if (!pawPaymentsConfigured()) {
    return NextResponse.json(
      { error: "Payment processing is not configured in this environment. Nothing was charged." },
      { status: 503 },
    );
  }

  const { id } = await context.params;
  const existing = await findOrderById(id);
  if (!existing || existing.userId !== session.id) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  const order = await refreshOrderFromPaw(existing);
  if (isPaidOrderStatus(order.status)) {
    return NextResponse.json(publicOrder(order));
  }

  try {
    const started = await startHostedCheckout(order);
    return NextResponse.json({
      ...publicOrder(started.order),
      paymentUrl: started.paymentUrl,
    });
  } catch (error) {
    const failure = customerPaymentError(error);
    return NextResponse.json({ error: failure.message }, { status: failure.status });
  }
}
