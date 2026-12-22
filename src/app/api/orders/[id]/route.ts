import { NextResponse } from "next/server";
import { findOrderById } from "@/lib/auth/accounts";
import { getSession } from "@/lib/auth/session";
import { publicOrder } from "@/lib/payments/checkout";
import { refreshOrderFromPaw } from "@/lib/payments/fulfillment";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  const { id } = await context.params;
  const order = await findOrderById(id);
  if (!order || order.userId !== session.id) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  const refreshed = await refreshOrderFromPaw(order);
  return NextResponse.json(publicOrder(refreshed));
}
