import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canRetryPayment,
  invoiceAmountMatchesOrder,
  mapInvoiceStatusToOrderStatus,
  nextOrderStatus,
} from "./status";

describe("PawPayments invoice status mapping", () => {
  it("maps documented invoice statuses onto stored order states", () => {
    assert.equal(mapInvoiceStatusToOrderStatus("created"), "payment_pending");
    assert.equal(mapInvoiceStatusToOrderStatus("waiting"), "payment_pending");
    assert.equal(mapInvoiceStatusToOrderStatus("confirming"), "confirming");
    assert.equal(mapInvoiceStatusToOrderStatus("partially_paid"), "partially_paid");
    assert.equal(mapInvoiceStatusToOrderStatus("success"), "paid");
    assert.equal(mapInvoiceStatusToOrderStatus("paid_over"), "paid");
    assert.equal(mapInvoiceStatusToOrderStatus("failed"), "payment_failed");
    assert.equal(mapInvoiceStatusToOrderStatus("high_risk"), "payment_failed");
    assert.equal(mapInvoiceStatusToOrderStatus("expired"), "cancelled");
    assert.equal(mapInvoiceStatusToOrderStatus("cancelled"), "cancelled");
    assert.equal(mapInvoiceStatusToOrderStatus("refunding"), "refunding");
    assert.equal(mapInvoiceStatusToOrderStatus("refunded"), "refunded");
    assert.equal(mapInvoiceStatusToOrderStatus("refund_failed_needs_review"), "refund_failed");
    assert.equal(mapInvoiceStatusToOrderStatus("unknown"), null);
  });

  it("keeps paid orders paid when an earlier webhook is replayed", () => {
    assert.equal(nextOrderStatus("payment_pending", "success"), "paid");
    assert.equal(nextOrderStatus("paid", "partially_paid"), null);
    assert.equal(nextOrderStatus("refunded", "success"), null);
  });

  it("allows retry for unpaid and cancelled orders", () => {
    assert.equal(canRetryPayment("payment_pending"), true);
    assert.equal(canRetryPayment("partially_paid"), true);
    assert.equal(canRetryPayment("cancelled"), true);
    assert.equal(canRetryPayment("paid"), false);
    assert.equal(canRetryPayment("refunded"), false);
  });

  it("settles against the issued invoice amount", () => {
    assert.equal(
      invoiceAmountMatchesOrder({
        invoiceStatus: "success",
        orderTotalCents: 5000,
        initialFiatAmount: 50,
      }),
      true,
    );
    assert.equal(
      invoiceAmountMatchesOrder({
        invoiceStatus: "success",
        orderTotalCents: 5000,
        initialFiatAmount: "49.00",
      }),
      false,
    );
    assert.equal(
      invoiceAmountMatchesOrder({
        invoiceStatus: "paid_over",
        orderTotalCents: 5000,
        initialFiatAmount: 50,
        fiatAmount: 52.1,
      }),
      true,
    );
  });
});
