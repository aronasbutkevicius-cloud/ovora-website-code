import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildInvoicePayload,
  checkoutReturnUrls,
  formatUsdAmount,
  PAWPAYMENTS_WEBHOOK_PATH,
} from "./pawpayments";

describe("PawPayments invoice payload", () => {
  it("formats USD totals as a decimal string", () => {
    assert.equal(formatUsdAmount(1999), "19.99");
    assert.equal(formatUsdAmount(5000), "50.00");
    assert.equal(formatUsdAmount(1), "0.01");
  });

  it("builds a STATIC USD invoice without pinning an asset", () => {
    const orderId = "3f1c2a90-6b7e-4d11-9c2a-0b1d2e3f4a5b";
    const payload = buildInvoicePayload({
      orderId,
      totalCents: 10899,
      siteUrl: "https://ovoralabs.com",
    });

    assert.equal(payload.amount, "108.99");
    assert.equal(payload.fiat_currency, "USD");
    assert.equal(payload.billing_type, "STATIC");
    assert.equal(payload.extra, orderId);
    assert.equal(payload.notify_url, `https://ovoralabs.com${PAWPAYMENTS_WEBHOOK_PATH}`);
    assert.equal(
      payload.on_paid_url,
      `https://ovoralabs.com/checkout/success?orderId=${orderId}`,
    );
    assert.equal(
      payload.on_cancel_url,
      `https://ovoralabs.com/checkout/cancel?orderId=${orderId}`,
    );
    assert.deepEqual(payload.metadata, { order_id: orderId });
    assert.equal("asset" in payload, false);
    assert.equal("accepted_coins" in payload, false);
  });

  it("strips a trailing slash from the site URL", () => {
    const urls = checkoutReturnUrls("order-1", "https://ovoralabs.com/");
    assert.equal(urls.notifyUrl, "https://ovoralabs.com/api/webhooks/pawpayments");
  });
});
