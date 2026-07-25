/**
 * Olderfall API — end-to-end integration tests
 *
 * Runs against the live API server (must be running on PORT or default 8080).
 * Uses only Node.js built-ins: node:test + node:assert + fetch.
 *
 * Run:  pnpm --filter @workspace/api-server test
 */

import { describe, it, before } from "node:test";
import assert from "node:assert/strict";

const PORT = process.env.PORT ?? 8080;
const BASE = `http://localhost:${PORT}/api`;

// ─── helpers ─────────────────────────────────────────────────────────────────

async function api(method, path, body) {
  const opts = {
    method,
    headers: { "Content-Type": "application/json" },
  };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch(`${BASE}${path}`, opts);
  let json;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, body: json };
}

const get  = (path)        => api("GET",   path);
const post = (path, body)  => api("POST",  path, body);
const patch = (path, body) => api("PATCH", path, body);

// Fixture wallets (checksummed-ish, lowercase in DB)
const SELLER = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const BUYER  = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const OTHER  = "0xcccccccccccccccccccccccccccccccccccccccc";

function minListing(overrides = {}) {
  return {
    sellerWallet:    SELLER,
    contractAddress: "0x866fd3556a2c714af32945a0c69a7c6f70fe25be",
    tokenId:         "9999",
    category:        "weapon",
    name:            "Test Sword",
    image:           "https://placehold.co/400x400.png",
    quantity:        1,
    openForTrade:    false,
    sellNowPrice:    "10.00",
    ...overrides,
  };
}

// ─── health ──────────────────────────────────────────────────────────────────

describe("GET /api/healthz", () => {
  it("returns 200 with status ok", async () => {
    const { status, body } = await get("/healthz");
    assert.equal(status, 200);
    assert.equal(body.status, "ok");
  });
});

// ─── auth ─────────────────────────────────────────────────────────────────────

describe("POST /api/auth/login", () => {
  it("issues a token for a valid wallet", async () => {
    const { status, body } = await post("/auth/login", { wallet: SELLER });
    assert.equal(status, 200);
    assert.ok(typeof body.token === "string" && body.token.length > 0, "token should be a non-empty string");
    assert.equal(body.wallet, SELLER);
  });

  it("returns 400 for a non-hex wallet", async () => {
    const { status } = await post("/auth/login", { wallet: "not-a-wallet" });
    assert.equal(status, 400);
  });

  it("returns 400 when wallet field is missing", async () => {
    const { status } = await post("/auth/login", {});
    assert.equal(status, 400);
  });
});

// ─── listings ─────────────────────────────────────────────────────────────────

describe("Listings CRUD", () => {
  let listingId;

  it("POST /listings — creates a listing and returns 201", async () => {
    const { status, body } = await post("/listings", minListing());
    assert.equal(status, 201);
    assert.ok(typeof body.id === "string", "id should be a string");
    assert.equal(body.status, "active");
    assert.equal(body.sellerWallet, SELLER);
    assert.equal(body.openForTrade, false);
    listingId = body.id;
  });

  it("GET /listings — includes the new listing in the active list", async () => {
    const { status, body } = await get("/listings");
    assert.equal(status, 200);
    assert.ok(Array.isArray(body), "body should be an array");
    const found = body.find((l) => l.id === listingId);
    assert.ok(found, "newly created listing should appear in the list");
    assert.equal(found.status, "active");
  });

  it("GET /listings?sellerWallet= — filters by seller", async () => {
    const { status, body } = await get(`/listings?sellerWallet=${SELLER}`);
    assert.equal(status, 200);
    assert.ok(body.every((l) => l.sellerWallet === SELLER), "all results should belong to the seller");
  });

  it("GET /listings/:id — returns the listing", async () => {
    const { status, body } = await get(`/listings/${listingId}`);
    assert.equal(status, 200);
    assert.equal(body.id, listingId);
    assert.equal(body.name, "Test Sword");
  });

  it("GET /listings/:id — returns 404 for unknown id", async () => {
    const { status } = await get("/listings/00000000-0000-0000-0000-000000000000");
    assert.equal(status, 404);
  });

  it("PATCH /listings/:id/cancel — rejects wrong seller (403)", async () => {
    const { status } = await patch(`/listings/${listingId}/cancel`, { sellerWallet: OTHER });
    assert.equal(status, 403);
  });

  it("PATCH /listings/:id/cancel — cancels as the seller", async () => {
    const { status, body } = await patch(`/listings/${listingId}/cancel`, { sellerWallet: SELLER });
    assert.equal(status, 200);
    assert.equal(body.status, "cancelled");
  });

  it("PATCH /listings/:id/cancel — cannot cancel an already-cancelled listing", async () => {
    const { status } = await patch(`/listings/${listingId}/cancel`, { sellerWallet: SELLER });
    assert.equal(status, 400);
  });

  it("GET /listings — cancelled listing no longer appears in active list", async () => {
    const { body } = await get("/listings");
    const found = body.find((l) => l.id === listingId);
    assert.equal(found, undefined, "cancelled listing should not appear in active listings");
  });
});

// ─── execute (buy) ────────────────────────────────────────────────────────────

describe("POST /listings/:id/execute", () => {
  let listingId;

  before(async () => {
    const { body } = await post("/listings", minListing({ tokenId: "8888" }));
    listingId = body.id;
  });

  it("marks the listing as completed and returns fee info", async () => {
    const { status, body } = await post(`/listings/${listingId}/execute`, {
      buyerWallet: BUYER,
      txHash: "0xdeadbeef000000000000000000000000000000000000000000000000deadbeef",
    });
    assert.equal(status, 200);
    assert.equal(body.status, "completed");
    assert.equal(body.listingId, listingId);
    assert.equal(body.buyerWallet, BUYER);
    assert.ok(typeof body.feeAmount === "string", "feeAmount should be a string");
  });

  it("cannot execute the same listing twice", async () => {
    const { status } = await post(`/listings/${listingId}/execute`, {
      buyerWallet: BUYER,
      txHash: "0xdeadbeef000000000000000000000000000000000000000000000000deadbeef",
    });
    assert.equal(status, 400);
  });
});

// ─── trade listings ───────────────────────────────────────────────────────────

describe("Trade listings (openForTrade: true)", () => {
  it("POST /listings — creates a trade listing", async () => {
    const { status, body } = await post("/listings", minListing({
      tokenId:     "7777",
      openForTrade: true,
      sellNowPrice: undefined,
      seeking:     "Any armor",
    }));
    assert.equal(status, 201);
    assert.equal(body.openForTrade, true);
    assert.equal(body.listingType, "trade");
  });

  it("GET /listings?openForTrade=true — returns only trade listings", async () => {
    const { status, body } = await get("/listings?openForTrade=true");
    assert.equal(status, 200);
    assert.ok(body.every((l) => l.openForTrade === true), "all results should be trade listings");
  });
});

// ─── offers ───────────────────────────────────────────────────────────────────

describe("Offers flow", () => {
  let listingId;
  let offerId;

  before(async () => {
    const { body } = await post("/listings", minListing({ tokenId: "6666" }));
    listingId = body.id;
  });

  it("POST /offers — creates an offer against an active listing", async () => {
    const { status, body } = await post("/offers", {
      listingId,
      offererWallet: BUYER,
      offerPrice:    "8.00",
      offerText:     "Will you take 8?",
    });
    assert.equal(status, 201);
    assert.ok(typeof body.id === "string");
    assert.equal(body.listingId, listingId);
    assert.equal(body.offererWallet, BUYER);
    assert.equal(body.status, "pending");
    offerId = body.id;
  });

  it("POST /offers — returns 404 for a non-existent listing", async () => {
    const { status } = await post("/offers", {
      listingId:     "00000000-0000-0000-0000-000000000000",
      offererWallet: BUYER,
    });
    assert.equal(status, 404);
  });

  it("GET /offers — rejects non-seller viewer (403)", async () => {
    const { status } = await get(`/offers?listingId=${listingId}&requesterWallet=${OTHER}`);
    assert.equal(status, 403);
  });

  it("GET /offers — returns offers to the seller", async () => {
    const { status, body } = await get(`/offers?listingId=${listingId}&requesterWallet=${SELLER}`);
    assert.equal(status, 200);
    assert.ok(Array.isArray(body));
    const found = body.find((o) => o.id === offerId);
    assert.ok(found, "the new offer should appear in the seller's offer list");
  });

  it("PATCH /offers/:id/accept — rejects non-seller (403)", async () => {
    const { status } = await patch(`/offers/${offerId}/accept`, { sellerWallet: OTHER });
    assert.equal(status, 403);
  });

  it("PATCH /offers/:id/accept — seller accepts the offer", async () => {
    const { status, body } = await patch(`/offers/${offerId}/accept`, { sellerWallet: SELLER });
    assert.equal(status, 200);
    assert.equal(body.status, "accepted");
    assert.equal(body.id, offerId);
  });

  it("listing is marked completed after offer acceptance", async () => {
    const { body } = await get(`/listings/${listingId}`);
    assert.equal(body.status, "completed");
  });

  it("POST /offers — cannot offer on a completed listing", async () => {
    const { status } = await post("/offers", {
      listingId,
      offererWallet: OTHER,
      offerText:     "Late offer",
    });
    assert.equal(status, 400);
  });
});

// ─── validation edge cases ────────────────────────────────────────────────────

describe("Input validation", () => {
  it("POST /listings — rejects missing required fields", async () => {
    const { status } = await post("/listings", { sellerWallet: SELLER });
    assert.equal(status, 400);
  });

  it("POST /listings — rejects unknown category", async () => {
    const { status } = await post("/listings", minListing({ category: "unknown" }));
    assert.equal(status, 400);
  });

  it("GET /listings/:id — rejects a malformed uuid gracefully", async () => {
    const { status } = await get("/listings/not-a-uuid");
    // Route returns 400 (invalid id) or 404 — either is acceptable; must not 500
    assert.ok(status === 400 || status === 404, `expected 400 or 404, got ${status}`);
  });
});
