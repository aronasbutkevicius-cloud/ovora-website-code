import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  orderIdFromWebhook,
  parsePawWebhookPayload,
  signPawWebhookBody,
  verifyPawSignature,
} from "./webhook";
import { nextOrderStatus } from "./status";

const API_KEY = "sk_sandbox_test_key_not_a_real_secret";

describe("PawPayments webhook signatures", () => {
  it("accepts a matching HMAC-SHA256 hex signature over the raw body", () => {
    const rawBody = '{"order_id":"65f1c3a4e8b1c2d3a4b5c6d7","status":"success"}';
    const signature = signPawWebhookBody(rawBody, API_KEY);
    assert.equal(verifyPawSignature(rawBody, signature, API_KEY), true);
    assert.equal(verifyPawSignature(Buffer.from(rawBody), signature, API_KEY), true);
  });

  it("rejects a tampered body, wrong key, or missing header", () => {
    const rawBody = '{"status":"success"}';
    const signature = signPawWebhookBody(rawBody, API_KEY);
    assert.equal(verifyPawSignature('{"status":"failed"}', signature, API_KEY), false);
    assert.equal(verifyPawSignature(rawBody, signature, "sk_live_other"), false);
    assert.equal(verifyPawSignature(rawBody, "", API_KEY), false);
    assert.equal(verifyPawSignature(rawBody, null, API_KEY), false);
    assert.equal(verifyPawSignature(rawBody, "abcd", API_KEY), false);
  });

  it("does not verify a re-serialized JSON body", () => {
    const rawBody = '{"status":"success","extra":"order-1"}';
    const signature = signPawWebhookBody(rawBody, API_KEY);
    const reserialized = JSON.stringify(JSON.parse(rawBody));
    if (reserialized !== rawBody) {
      assert.equal(verifyPawSignature(reserialized, signature, API_KEY), false);
    }
    const spaced = '{"status": "success", "extra": "order-1"}';
    assert.equal(verifyPawSignature(spaced, signature, API_KEY), false);
  });
});

describe("PawPayments webhook payload handling", () => {
  it("reads the merchant order id from extra or metadata", () => {
    assert.equal(orderIdFromWebhook({ extra: "order-123" }), "order-123");
    assert.equal(orderIdFromWebhook({ metadata: { order_id: "order-456" } }), "order-456");
    assert.equal(orderIdFromWebhook({}), null);
  });

  it("parses a raw invoice snapshot and ignores invalid JSON", () => {
    const payload = parsePawWebhookPayload(
      '{"order_id":"abc","status":"confirming","extra":"order-1"}',
    );
    assert.equal(payload?.status, "confirming");
    assert.equal(parsePawWebhookPayload("not-json"), null);
  });

  it("maps invoice statuses onto the order model idempotently", () => {
    assert.equal(nextOrderStatus("payment_pending", "confirming"), "confirming");
    assert.equal(nextOrderStatus("confirming", "success"), "paid");
    assert.equal(nextOrderStatus("paid", "success"), null);
    assert.equal(nextOrderStatus("paid", "confirming"), null);
    assert.equal(nextOrderStatus("paid", "refunded"), "refunded");
    assert.equal(nextOrderStatus("partially_paid", "cancelled"), "cancelled");
    assert.equal(nextOrderStatus("payment_pending", "paid_over"), "paid");
    assert.equal(nextOrderStatus("confirming", "created"), null);
  });
});
