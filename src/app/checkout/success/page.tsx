import { CheckoutReturn, type CheckoutOrderView } from "@/components/CheckoutReturn";
import { findOrderById } from "@/lib/auth/accounts";
import { getSession } from "@/lib/auth/session";
import { publicOrder } from "@/lib/payments/checkout";
import { refreshOrderFromPaw } from "@/lib/payments/fulfillment";

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ orderId?: string }>;
}) {
  const session = await getSession();
  const { orderId = "" } = await searchParams;
  let initial: CheckoutOrderView | null = null;
  if (session && orderId) {
    const order = await findOrderById(orderId);
    if (order && order.userId === session.id) {
      initial = publicOrder(await refreshOrderFromPaw(order));
    }
  }

  return (
    <section className="py-12 lg:py-16 bg-canvas min-h-[60vh]">
      <div className="content-container max-w-2xl">
        <CheckoutReturn orderId={orderId} initial={initial} mode="success" />
      </div>
    </section>
  );
}
