import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { compare, hash } from "bcryptjs";
import { accountStoreMode } from "@/lib/auth/secret";
import type { SessionUser } from "@/lib/auth/token";

export type StoredUser = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  organization: string;
  researchPurpose: string;
  ruoAck: boolean;
  ageAck: boolean;
  phoneE164: string | null;
  smsConsentAt: string | null;
  smsConsentText: string | null;
  smsConsentVersion: string | null;
  createdAt: string;
};

export type PublicUser = Omit<StoredUser, "passwordHash">;

export type OrderLine = {
  variantSlug: string;
  name: string;
  dose: string;
  quantity: number;
  unitCents: number;
};

export type OrderStatus =
  | "payment_pending"
  | "confirming"
  | "partially_paid"
  | "paid"
  | "payment_failed"
  | "cancelled"
  | "refunding"
  | "refunded"
  | "refund_failed";

export type OrderShipping = {
  email: string;
  fullName: string;
  address1: string;
  city: string;
  stateRegion: string;
  postal: string;
};

export type StoredOrder = {
  id: string;
  userId: string;
  items: OrderLine[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  researchPurpose: string;
  status: OrderStatus;
  createdAt: string;
  shipping: OrderShipping | null;
  pawInvoiceId: string | null;
  pawPaymentUrl: string | null;
  pawStatus: string | null;
  paidAt: string | null;
};

export type StoredRedemption = {
  id: string;
  userId: string;
  phoneE164: string | null;
  orderId: string;
  createdAt: string;
};

export type DiscountState = "eligible" | "needs_opt_in" | "used";

type Database = {
  users: StoredUser[];
  orders: StoredOrder[];
  redemptions: StoredRedemption[];
};

function filePath() {
  return path.join(process.cwd(), ".data", "accounts.json");
}

async function readFileDb(): Promise<Database> {
  try {
    const raw = await readFile(filePath(), "utf8");
    const parsed = JSON.parse(raw) as Database;
    return {
      users: parsed.users ?? [],
      orders: (parsed.orders ?? []).map(normalizeOrder),
      redemptions: parsed.redemptions ?? [],
    };
  } catch {
    return { users: [], orders: [], redemptions: [] };
  }
}

async function writeFileDb(db: Database) {
  const dir = path.dirname(filePath());
  await mkdir(dir, { recursive: true });
  const tmp = `${filePath()}.tmp`;
  await writeFile(tmp, JSON.stringify(db, null, 2));
  await rename(tmp, filePath());
}

function sqlClient() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("DATABASE_URL is not set");
  return neon(url);
}

let schemaPromise: Promise<void> | null = null;

function ensureSchema() {
  schemaPromise ??= (async () => {
    const sql = sqlClient();
    await sql`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        organization TEXT NOT NULL,
        research_purpose TEXT NOT NULL,
        ruo_ack BOOLEAN NOT NULL,
        age_ack BOOLEAN NOT NULL,
        phone_e164 TEXT UNIQUE,
        sms_consent_at TIMESTAMPTZ,
        sms_consent_text TEXT,
        sms_consent_version TEXT,
        created_at TIMESTAMPTZ NOT NULL
      )
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id),
        items_json TEXT NOT NULL,
        subtotal_cents INTEGER NOT NULL,
        discount_cents INTEGER NOT NULL,
        shipping_cents INTEGER NOT NULL,
        total_cents INTEGER NOT NULL,
        research_purpose TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        shipping_json TEXT,
        paw_invoice_id TEXT,
        paw_payment_url TEXT,
        paw_status TEXT,
        paid_at TIMESTAMPTZ
      )
    `;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_json TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS paw_invoice_id TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS paw_payment_url TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS paw_status TEXT`;
    await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ`;
    await sql`CREATE INDEX IF NOT EXISTS orders_paw_invoice_id_idx ON orders (paw_invoice_id)`;
    await sql`
      CREATE TABLE IF NOT EXISTS discount_redemptions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE,
        phone_e164 TEXT UNIQUE,
        order_id TEXT NOT NULL UNIQUE,
        created_at TIMESTAMPTZ NOT NULL
      )
    `;
    await sql`ALTER TABLE discount_redemptions ALTER COLUMN phone_e164 DROP NOT NULL`;
  })();
  return schemaPromise;
}

export function toPublic(user: StoredUser): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    organization: user.organization,
    researchPurpose: user.researchPurpose,
    ruoAck: user.ruoAck,
    ageAck: user.ageAck,
    phoneE164: user.phoneE164,
    smsConsentAt: user.smsConsentAt,
    smsConsentText: user.smsConsentText,
    smsConsentVersion: user.smsConsentVersion,
    createdAt: user.createdAt,
  };
}

type UserRow = {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  organization: string;
  research_purpose: string;
  ruo_ack: boolean;
  age_ack: boolean;
  phone_e164: string | null;
  sms_consent_at: string | Date | null;
  sms_consent_text: string | null;
  sms_consent_version: string | null;
  created_at: string | Date;
};

function iso(value: string | Date | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

const ORDER_STATUSES: ReadonlySet<string> = new Set([
  "payment_pending",
  "confirming",
  "partially_paid",
  "paid",
  "payment_failed",
  "cancelled",
  "refunding",
  "refunded",
  "refund_failed",
]);

function asOrderStatus(value: unknown): OrderStatus {
  return typeof value === "string" && ORDER_STATUSES.has(value)
    ? (value as OrderStatus)
    : "payment_pending";
}

function parseShipping(value: unknown): OrderShipping | null {
  let parsed = value;
  if (typeof value === "string") {
    if (!value) return null;
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object") return null;
  const row = parsed as Record<string, unknown>;
  const email = typeof row.email === "string" ? row.email : "";
  const fullName = typeof row.fullName === "string" ? row.fullName : "";
  const address1 = typeof row.address1 === "string" ? row.address1 : "";
  const city = typeof row.city === "string" ? row.city : "";
  const stateRegion = typeof row.stateRegion === "string" ? row.stateRegion : "";
  const postal = typeof row.postal === "string" ? row.postal : "";
  if (!email || !fullName || !address1 || !city || !stateRegion || !postal) return null;
  return { email, fullName, address1, city, stateRegion, postal };
}

function normalizeOrder(order: StoredOrder): StoredOrder {
  return {
    ...order,
    status: asOrderStatus(order.status),
    shipping: parseShipping(order.shipping),
    pawInvoiceId: order.pawInvoiceId ?? null,
    pawPaymentUrl: order.pawPaymentUrl ?? null,
    pawStatus: order.pawStatus ?? null,
    paidAt: order.paidAt ?? null,
  };
}

type OrderRow = {
  id: string;
  user_id: string;
  items_json: string;
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  total_cents: number;
  research_purpose: string;
  status: string;
  created_at: string | Date;
  shipping_json?: string | null;
  paw_invoice_id?: string | null;
  paw_payment_url?: string | null;
  paw_status?: string | null;
  paid_at?: string | Date | null;
};

function parseOrderItems(value: unknown): OrderLine[] {
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((line): line is OrderLine => Boolean(line) && typeof line === "object");
}

function rowToOrder(row: OrderRow): StoredOrder {
  return {
    id: row.id,
    userId: row.user_id,
    items: parseOrderItems(row.items_json),
    subtotalCents: row.subtotal_cents,
    discountCents: row.discount_cents,
    shippingCents: row.shipping_cents,
    totalCents: row.total_cents,
    researchPurpose: row.research_purpose,
    status: asOrderStatus(row.status),
    createdAt: iso(row.created_at) ?? new Date(0).toISOString(),
    shipping: parseShipping(row.shipping_json),
    pawInvoiceId: row.paw_invoice_id ?? null,
    pawPaymentUrl: row.paw_payment_url ?? null,
    pawStatus: row.paw_status ?? null,
    paidAt: iso(row.paid_at ?? null),
  };
}

function rowToUser(row: UserRow): StoredUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    organization: row.organization,
    researchPurpose: row.research_purpose,
    ruoAck: row.ruo_ack,
    ageAck: row.age_ack,
    phoneE164: row.phone_e164,
    smsConsentAt: iso(row.sms_consent_at),
    smsConsentText: row.sms_consent_text,
    smsConsentVersion: row.sms_consent_version,
    createdAt: iso(row.created_at) ?? new Date(0).toISOString(),
  };
}

export async function findUserByEmail(email: string): Promise<StoredUser | null> {
  const normalized = email.trim().toLowerCase();
  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    return db.users.find((user) => user.email === normalized) ?? null;
  }
  if (accountStoreMode() === "disabled") return null;
  await ensureSchema();
  const sql = sqlClient();
  const rows = await sql`SELECT * FROM users WHERE email = ${normalized} LIMIT 1`;
  const row = rows[0] as UserRow | undefined;
  return row ? rowToUser(row) : null;
}

export async function findUserById(id: string): Promise<StoredUser | null> {
  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    return db.users.find((user) => user.id === id) ?? null;
  }
  if (accountStoreMode() === "disabled") return null;
  await ensureSchema();
  const sql = sqlClient();
  const rows = await sql`SELECT * FROM users WHERE id = ${id} LIMIT 1`;
  const row = rows[0] as UserRow | undefined;
  return row ? rowToUser(row) : null;
}

export async function findUserByPhone(phoneE164: string): Promise<StoredUser | null> {
  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    return db.users.find((user) => user.phoneE164 === phoneE164) ?? null;
  }
  if (accountStoreMode() === "disabled") return null;
  await ensureSchema();
  const sql = sqlClient();
  const rows = await sql`SELECT * FROM users WHERE phone_e164 = ${phoneE164} LIMIT 1`;
  const row = rows[0] as UserRow | undefined;
  return row ? rowToUser(row) : null;
}

export async function createUser(input: {
  email: string;
  name: string;
  password: string;
  organization: string;
  researchPurpose: string;
}): Promise<StoredUser> {
  const email = input.email.trim().toLowerCase();
  const user: StoredUser = {
    id: crypto.randomUUID(),
    email,
    name: input.name.trim(),
    passwordHash: await hash(input.password, 12),
    organization: input.organization.trim(),
    researchPurpose: input.researchPurpose,
    ruoAck: true,
    ageAck: true,
    phoneE164: null,
    smsConsentAt: null,
    smsConsentText: null,
    smsConsentVersion: null,
    createdAt: new Date().toISOString(),
  };

  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    if (db.users.some((existing) => existing.email === email)) {
      throw new Error("EMAIL_TAKEN");
    }
    db.users.push(user);
    await writeFileDb(db);
    return user;
  }

  await ensureSchema();
  const sql = sqlClient();
  try {
    await sql`
      INSERT INTO users (
        id, email, name, password_hash, organization, research_purpose,
        ruo_ack, age_ack, created_at
      ) VALUES (
        ${user.id}, ${user.email}, ${user.name}, ${user.passwordHash},
        ${user.organization}, ${user.researchPurpose}, ${user.ruoAck},
        ${user.ageAck}, ${user.createdAt}
      )
    `;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("unique") || message.toLowerCase().includes("duplicate")) {
      throw new Error("EMAIL_TAKEN");
    }
    throw error;
  }
  return user;
}

export async function verifyPassword(user: StoredUser, password: string) {
  return compare(password, user.passwordHash);
}

export function toSession(user: StoredUser): SessionUser {
  return { id: user.id, email: user.email, name: user.name };
}

export async function saveSmsConsent(
  userId: string,
  phoneE164: string,
  consentText: string,
  consentVersion: string,
): Promise<"ok" | "phone_taken" | "locked"> {
  const existingPhone = await findUserByPhone(phoneE164);
  if (existingPhone && existingPhone.id !== userId) return "phone_taken";

  const user = await findUserById(userId);
  if (!user) throw new Error("USER_MISSING");
  if (await userHasRedemption(userId)) return "locked";

  const consentAt = new Date().toISOString();

  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    const row = db.users.find((entry) => entry.id === userId);
    if (!row) throw new Error("USER_MISSING");
    row.phoneE164 = phoneE164;
    row.smsConsentAt = consentAt;
    row.smsConsentText = consentText;
    row.smsConsentVersion = consentVersion;
    await writeFileDb(db);
    return "ok";
  }

  await ensureSchema();
  const sql = sqlClient();
  try {
    await sql`
      UPDATE users
      SET phone_e164 = ${phoneE164},
          sms_consent_at = ${consentAt},
          sms_consent_text = ${consentText},
          sms_consent_version = ${consentVersion}
      WHERE id = ${userId}
    `;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.toLowerCase().includes("unique") || message.toLowerCase().includes("duplicate")) {
      return "phone_taken";
    }
    throw error;
  }
  return "ok";
}

async function userHasOrder(userId: string) {
  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    return db.orders.some((order) => order.userId === userId);
  }
  await ensureSchema();
  const sql = sqlClient();
  const rows = await sql`SELECT id FROM orders WHERE user_id = ${userId} LIMIT 1`;
  return rows.length > 0;
}

async function userHasRedemption(userId: string) {
  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    return db.redemptions.some((entry) => entry.userId === userId);
  }
  await ensureSchema();
  const sql = sqlClient();
  const rows = await sql`SELECT id FROM discount_redemptions WHERE user_id = ${userId} LIMIT 1`;
  return rows.length > 0;
}

async function phoneHasRedemption(phoneE164: string) {
  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    return db.redemptions.some((entry) => entry.phoneE164 === phoneE164);
  }
  await ensureSchema();
  const sql = sqlClient();
  const rows = await sql`SELECT id FROM discount_redemptions WHERE phone_e164 = ${phoneE164} LIMIT 1`;
  return rows.length > 0;
}

function isUniqueViolation(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  const lower = message.toLowerCase();
  return lower.includes("unique") || lower.includes("duplicate");
}

export async function getDiscountState(userId: string): Promise<DiscountState> {
  const user = await findUserById(userId);
  if (!user) return "used";
  if ((await userHasOrder(userId)) || (await userHasRedemption(userId))) return "used";
  if (user.phoneE164 && (await phoneHasRedemption(user.phoneE164))) return "used";
  return "eligible";
}

export async function placeOrder(input: {
  userId: string;
  items: OrderLine[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  researchPurpose: string;
  applyDiscount: boolean;
  shipping?: OrderShipping | null;
}): Promise<StoredOrder> {
  const order: StoredOrder = {
    id: crypto.randomUUID(),
    userId: input.userId,
    items: input.items,
    subtotalCents: input.subtotalCents,
    discountCents: input.applyDiscount ? input.discountCents : 0,
    shippingCents: input.shippingCents,
    totalCents: input.applyDiscount
      ? input.subtotalCents - input.discountCents + input.shippingCents
      : input.subtotalCents + input.shippingCents,
    researchPurpose: input.researchPurpose,
    status: "payment_pending",
    createdAt: new Date().toISOString(),
    shipping: input.shipping ?? null,
    pawInvoiceId: null,
    pawPaymentUrl: null,
    pawStatus: null,
    paidAt: null,
  };

  const user = await findUserById(input.userId);
  if (!user) throw new Error("USER_MISSING");

  const clearDiscount = () => {
    order.discountCents = 0;
    order.totalCents = order.subtotalCents + order.shippingCents;
  };

  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    const phoneTaken =
      Boolean(user.phoneE164) &&
      db.redemptions.some((entry) => entry.phoneE164 === user.phoneE164);
    const already =
      db.orders.some((entry) => entry.userId === input.userId) ||
      db.redemptions.some((entry) => entry.userId === input.userId) ||
      phoneTaken;
    const apply = input.applyDiscount && order.discountCents > 0 && !already;
    if (!apply) clearDiscount();
    db.orders.push(order);
    if (apply) {
      db.redemptions.push({
        id: crypto.randomUUID(),
        userId: input.userId,
        phoneE164: user.phoneE164,
        orderId: order.id,
        createdAt: order.createdAt,
      });
    }
    await writeFileDb(db);
    return order;
  }

  await ensureSchema();
  const sql = sqlClient();
  const state = await getDiscountState(input.userId);
  const apply = input.applyDiscount && order.discountCents > 0 && state === "eligible";
  if (!apply) {
    clearDiscount();
    await insertOrder(sql, order);
    return order;
  }

  const redemptionId = crypto.randomUUID();
  try {
    await sql.transaction([
      sql`
        INSERT INTO orders (
          id, user_id, items_json, subtotal_cents, discount_cents, shipping_cents,
          total_cents, research_purpose, status, created_at, shipping_json,
          paw_invoice_id, paw_payment_url, paw_status, paid_at
        ) VALUES (
          ${order.id}, ${order.userId}, ${JSON.stringify(order.items)},
          ${order.subtotalCents}, ${order.discountCents}, ${order.shippingCents},
          ${order.totalCents}, ${order.researchPurpose}, ${order.status}, ${order.createdAt},
          ${order.shipping ? JSON.stringify(order.shipping) : null},
          ${order.pawInvoiceId}, ${order.pawPaymentUrl}, ${order.pawStatus}, ${order.paidAt}
        )
      `,
      sql`
        INSERT INTO discount_redemptions (id, user_id, phone_e164, order_id, created_at)
        VALUES (${redemptionId}, ${order.userId}, ${user.phoneE164}, ${order.id}, ${order.createdAt})
      `,
    ]);
    return order;
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    clearDiscount();
    await insertOrder(sql, order);
    return order;
  }
}

export async function findOrderById(id: string): Promise<StoredOrder | null> {
  if (!id) return null;
  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    return db.orders.find((order) => order.id === id) ?? null;
  }
  if (accountStoreMode() === "disabled") return null;
  await ensureSchema();
  const sql = sqlClient();
  const rows = await sql`SELECT * FROM orders WHERE id = ${id} LIMIT 1`;
  const row = rows[0] as OrderRow | undefined;
  return row ? rowToOrder(row) : null;
}

export async function findOrderByPawInvoiceId(invoiceId: string): Promise<StoredOrder | null> {
  if (!invoiceId) return null;
  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    return db.orders.find((order) => order.pawInvoiceId === invoiceId) ?? null;
  }
  if (accountStoreMode() === "disabled") return null;
  await ensureSchema();
  const sql = sqlClient();
  const rows = await sql`SELECT * FROM orders WHERE paw_invoice_id = ${invoiceId} LIMIT 1`;
  const row = rows[0] as OrderRow | undefined;
  return row ? rowToOrder(row) : null;
}

export async function applyOrderPaymentUpdate(input: {
  orderId: string;
  status: OrderStatus;
  pawInvoiceId: string | null;
  pawPaymentUrl: string | null;
  pawStatus: string | null;
  paidAt: string | null;
}): Promise<StoredOrder | null> {
  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    const order = db.orders.find((entry) => entry.id === input.orderId);
    if (!order) return null;
    order.status = input.status;
    order.pawInvoiceId = input.pawInvoiceId;
    order.pawPaymentUrl = input.pawPaymentUrl;
    order.pawStatus = input.pawStatus;
    order.paidAt = input.paidAt;
    await writeFileDb(db);
    return order;
  }
  if (accountStoreMode() === "disabled") return null;
  await ensureSchema();
  const sql = sqlClient();
  await sql`
    UPDATE orders
    SET status = ${input.status},
        paw_invoice_id = ${input.pawInvoiceId},
        paw_payment_url = ${input.pawPaymentUrl},
        paw_status = ${input.pawStatus},
        paid_at = ${input.paidAt}
    WHERE id = ${input.orderId}
  `;
  return findOrderById(input.orderId);
}

async function insertOrder(
  sql: ReturnType<typeof sqlClient>,
  order: StoredOrder,
) {
  await sql`
    INSERT INTO orders (
      id, user_id, items_json, subtotal_cents, discount_cents, shipping_cents,
      total_cents, research_purpose, status, created_at, shipping_json,
      paw_invoice_id, paw_payment_url, paw_status, paid_at
    ) VALUES (
      ${order.id}, ${order.userId}, ${JSON.stringify(order.items)},
      ${order.subtotalCents}, ${order.discountCents}, ${order.shippingCents},
      ${order.totalCents}, ${order.researchPurpose}, ${order.status}, ${order.createdAt},
      ${order.shipping ? JSON.stringify(order.shipping) : null},
      ${order.pawInvoiceId}, ${order.pawPaymentUrl}, ${order.pawStatus}, ${order.paidAt}
    )
  `;
}

function orderLinesFromJson(value: unknown): Array<{ variantSlug?: unknown; quantity?: unknown }> {
  let parsed = value;
  if (typeof value === "string") {
    if (value.length === 0) return [];
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((line): line is { variantSlug?: unknown; quantity?: unknown } =>
    Boolean(line) && typeof line === "object",
  );
}

function addSoldUnits(totals: Map<string, number>, line: { variantSlug?: unknown; quantity?: unknown }) {
  if (typeof line.variantSlug !== "string" || line.variantSlug.length === 0) return;
  if (typeof line.quantity !== "number" || !Number.isInteger(line.quantity)) return;
  if (line.quantity < 1 || line.quantity > 100_000) return;
  totals.set(line.variantSlug, (totals.get(line.variantSlug) ?? 0) + line.quantity);
}

/**
 * Units sold per catalog variant, from stored order lines only.
 * Returns null when the account store is disabled or the read fails.
 * Never includes buyer, address, or payment fields.
 */
export async function listSoldVariantQuantities(): Promise<Map<string, number> | null> {
  const mode = accountStoreMode();
  if (mode === "disabled") return null;
  try {
    if (mode === "file") {
      const db = await readFileDb();
      const totals = new Map<string, number>();
      for (const order of db.orders) {
        if (order.status !== "paid") continue;
        for (const line of order.items) addSoldUnits(totals, line);
      }
      return totals;
    }

    const sql = sqlClient();
    const rows = (await sql`SELECT items_json FROM orders WHERE status = 'paid'`) as Array<{
      items_json?: unknown;
    }>;
    const totals = new Map<string, number>();
    for (const row of rows) {
      for (const line of orderLinesFromJson(row.items_json)) addSoldUnits(totals, line);
    }
    return totals;
  } catch {
    return null;
  }
}

export type SmsOptInExport = {
  email: string;
  name: string;
  organization: string;
  phoneE164: string;
  consentAt: string;
  consentVersion: string;
  consentText: string;
};

export async function listSmsOptIns(): Promise<SmsOptInExport[]> {
  if (accountStoreMode() === "file") {
    const db = await readFileDb();
    return db.users
      .filter((user) => user.phoneE164 && user.smsConsentAt && user.smsConsentText && user.smsConsentVersion)
      .map((user) => ({
        email: user.email,
        name: user.name,
        organization: user.organization,
        phoneE164: user.phoneE164 as string,
        consentAt: user.smsConsentAt as string,
        consentVersion: user.smsConsentVersion as string,
        consentText: user.smsConsentText as string,
      }));
  }
  if (accountStoreMode() === "disabled") return [];
  await ensureSchema();
  const sql = sqlClient();
  const rows = await sql`
    SELECT email, name, organization, phone_e164, sms_consent_at, sms_consent_version, sms_consent_text
    FROM users
    WHERE phone_e164 IS NOT NULL AND sms_consent_at IS NOT NULL
    ORDER BY sms_consent_at ASC
  `;
  return (rows as UserRow[]).map((row) => ({
    email: row.email,
    name: row.name,
    organization: row.organization,
    phoneE164: row.phone_e164 as string,
    consentAt: iso(row.sms_consent_at) ?? "",
    consentVersion: row.sms_consent_version ?? "",
    consentText: row.sms_consent_text ?? "",
  }));
}
