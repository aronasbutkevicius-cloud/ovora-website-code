"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCart } from "@/components/CartProvider";
import { formatCents } from "@/lib/money";
import { supportEmail } from "@/lib/site";

export type CheckoutOrderView = {
  orderId: string;
  status: string;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  discountApplied: boolean;
  paidAt: string | null;
  paymentUrl: string | null;
};

const PAID = new Set(["paid"]);
const WAITING = new Set(["payment_pending", "confirming", "partially_paid"]);

export function CheckoutReturn({
  orderId,
  initial,
  mode,
}: {
  orderId: string;
  initial: CheckoutOrderView | null;
  mode: "success" | "cancel";
}) {
  const { clearCart } = useCart();
  const [order, setOrder] = useState<CheckoutOrderView | null>(initial);
  const [error, setError] = useState(orderId ? "" : "This order could not be loaded.");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (order && PAID.has(order.status)) clearCart();
  }, [order, clearCart]);

  useEffect(() => {
    if (!orderId) return;
    let cancelled = false;
    let timer: number | undefined;

    async function load() {
      try {
        const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}`);
        const data = (await response.json()) as CheckoutOrderView & { error?: string };
        if (cancelled) return;
        if (!response.ok) {
          setError(data.error || "This order could not be loaded.");
          return;
        }
        setOrder(data);
        setError("");
        if (WAITING.has(data.status)) {
          timer = window.setTimeout(() => {
            void load();
          }, 2500);
        }
      } catch {
        if (!cancelled) setError("This order could not be loaded.");
      }
    }

    void load();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [orderId]);

  async function retryPayment() {
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}/pay`, {
        method: "POST",
      });
      const data = (await response.json()) as CheckoutOrderView & { error?: string };
      if (!response.ok) {
        setError(data.error || "Payment could not be restarted.");
        setPending(false);
        return;
      }
      if (data.status === "paid") {
        setOrder(data);
        setPending(false);
        return;
      }
      if (data.paymentUrl) {
        window.location.href = data.paymentUrl;
        return;
      }
      setError("The payment provider did not return a checkout URL.");
      setPending(false);
    } catch {
      setError("Payment could not be restarted. Nothing was charged.");
      setPending(false);
    }
  }

  if (!order) {
    return (
      <div className="rounded-2xl border border-line glass-panel p-8">
        <h1 className="text-3xl font-semibold text-ink tracking-tight mb-3">Order status</h1>
        <p className="text-ink-soft">{error || "Loading order…"}</p>
        {error && (
          <Link
            href="/checkout"
            className="mt-6 inline-flex items-center justify-center h-11 px-6 rounded-full border border-line text-ink text-sm font-medium hover:bg-surface-2 transition-colors"
          >
            Return to checkout
          </Link>
        )}
      </div>
    );
  }

  const paid = PAID.has(order.status);
  const waiting = WAITING.has(order.status);
  const failed = order.status === "payment_failed" || order.status === "cancelled";

  let eyebrow = "Payment";
  let title = "Payment status";
  let body = `Reference ${order.orderId}.`;

  if (paid) {
    eyebrow = "Order confirmed";
    title = "Payment received";
    body = `Thank you. Reference ${order.orderId} is paid for ${formatCents(order.totalCents)}. We will process the order within 0–2 business days.`;
  } else if (order.status === "partially_paid") {
    eyebrow = "Partial payment";
    title = "Payment is incomplete";
    body = `Reference ${order.orderId} still has an outstanding balance. Continue on the same payment page to finish paying.`;
  } else if (order.status === "confirming") {
    eyebrow = "Confirming";
    title = "Payment is confirming";
    body = `Reference ${order.orderId} is waiting for payment confirmation. This page updates automatically.`;
  } else if (mode === "cancel" || failed) {
    eyebrow = "Checkout";
    title = failed ? "Payment was not completed" : "Checkout was cancelled";
    body = `Nothing further was charged for reference ${order.orderId}. You can retry payment for this order.`;
  } else if (waiting) {
    eyebrow = "Payment pending";
    title = "Waiting for payment confirmation";
    body = `Reference ${order.orderId} is saved. If you already paid, this page will update when confirmation arrives.`;
  } else if (order.status === "refunded" || order.status === "refunding") {
    eyebrow = "Refund";
    title = order.status === "refunded" ? "Payment was refunded" : "Refund in progress";
    body = `Reference ${order.orderId} is in a refund state. Email ${supportEmail} if you need help.`;
  }

  return (
    <div className="rounded-2xl border border-line glass-panel p-8">
      <p className="text-xs uppercase tracking-[0.16em] text-accent font-medium mb-3">{eyebrow}</p>
      <h1 className="text-3xl font-semibold text-ink tracking-tight mb-3">{title}</h1>
      <p className="text-ink-soft leading-relaxed mb-4">{body}</p>
      <dl className="space-y-2 text-sm mb-6">
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Order total</dt>
          <dd className="text-ink font-medium">{formatCents(order.totalCents)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted">Status</dt>
          <dd className="text-ink font-medium">{order.status.replaceAll("_", " ")}</dd>
        </div>
      </dl>
      {error && (
        <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-4 py-3 mb-4">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-col sm:flex-row gap-3">
        {!paid && (waiting || failed || mode === "cancel") && (
          <button
            type="button"
            onClick={() => void retryPayment()}
            disabled={pending}
            className="inline-flex items-center justify-center h-11 px-6 rounded-full bg-brand text-on-ink text-sm font-medium hover:bg-brand-hover transition-colors disabled:opacity-60"
          >
            {pending
              ? "Opening checkout…"
              : order.status === "partially_paid"
                ? "Finish payment"
                : "Retry payment"}
          </button>
        )}
        <Link
          href="/store"
          className="inline-flex items-center justify-center h-11 px-6 rounded-full border border-line text-ink text-sm font-medium hover:bg-surface-2 transition-colors"
        >
          Return to catalog
        </Link>
        <a
          href={`mailto:${supportEmail}?subject=${encodeURIComponent(`Order ${order.orderId}`)}`}
          className="inline-flex items-center justify-center h-11 px-6 rounded-full border border-line text-ink text-sm font-medium hover:bg-surface-2 transition-colors"
        >
          Email support
        </a>
      </div>
    </div>
  );
}
