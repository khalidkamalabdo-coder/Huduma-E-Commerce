# Huduma Quantum Market

A futuristic marketplace for buyers and sellers, with OTP-secured access, product discovery, listings, messaging, notifications, and an administrator workspace.

## Marketplace experience

Visitors can explore the public, live catalog before signing in. Buyer accounts can manage their profile, saved products, delivery addresses, comparison list, browser-persisted cart, and order history from the protected marketplace workspace. Cart checkout submits order requests and reserves inventory; it does not collect payment.

Administrator inventory supports size/color variants with individual SKUs and stock, audited additions/reductions/adjustments, movement history, low-stock and out-of-stock alerts, searchable filters, and CSV reporting. Legacy listings continue using their existing product-level stock. The frontend sends an idempotency key so retries do not reserve inventory twice; older API clients may omit it and retain the prior checkout behavior, though their retries cannot be deduplicated.

The admin catalog supports selecting up to 50 listings per bulk operation, with transactional price, stock, category, publishing, activation, and deletion changes. Bulk stock updates require a target for each legacy product or variant and record an inventory movement with the supplied reason. Listings with order or inventory history are archived rather than hard-deleted. Bulk operations, checkout, cancellation, and inventory history use MongoDB transactions; standalone MongoDB does not support these workflows, and the backend does not silently bypass transaction safeguards.

The owner-only Shipping tab manages active delivery methods, fees, and delivery estimates. Buyers can select a method during single-item or cart checkout; its name, fee, and estimated date are stored on each order as a checkout-time snapshot. Cart shipping is charged per product/variant order line. Administrators can dispatch orders with unique tracking numbers, advance shipment status, confirm delivery, and review persistent shipping history; buyers and sellers see the same tracking and delivery updates in order history. M-Pesa currently accepts only whole-KES order totals, so a fractional product-plus-shipping total cannot be paid with M-Pesa.

The owner-only Promotions tab manages percentage or fixed-amount coupon codes, expiration, minimum item subtotal, maximum percentage discount, total and per-customer redemption limits, and activation. Buyers can validate coupons against live cart and shipping data before checkout; checkout revalidates the code and computes all discounts on the backend, excludes shipping from the discount, and stores the coupon and allocated discount on each order. Cart discounts are allocated across its separate product/variant orders. Percentage discounts round to the nearest whole KES (half-KES rounds up); fixed discounts are whole-KES values. Checkout rejects a coupon if it would make any individual order unpayable with M-Pesa's whole-KES requirement. Successful redemptions and discount totals are recorded for administrator analytics.

The configured administrator can inspect the connected MongoDB topology and transaction support in the catalog or through `GET /api/admin/database/capabilities`. Bulk operations use `PATCH /api/admin/products/bulk`; both routes are restricted to the configured Google-authenticated owner.

For local development on Windows, configure a single-node replica set instead of standalone MongoDB:

1. Stop any existing MongoDB service using the local development port and create a data directory: `New-Item -ItemType Directory -Force C:\data\db`.
2. In one terminal, start MongoDB with `mongod --replSet rs0 --dbpath C:\data\db --bind_ip 127.0.0.1`.
3. In a second terminal, initialize it once with `mongosh --host 127.0.0.1:27017 --eval "rs.initiate()"`.
4. Configure the backend development `MONGO_URI` as `mongodb://127.0.0.1:27017/Huduma-Shop?replicaSet=rs0`.

These commands are for a local development instance only; do not start a second server on a port already used by an existing MongoDB service.

For local development, the frontend defaults to the current page hostname on port 5000. This supports local and same-LAN development only; it does not make a local backend reachable over the public internet. See [backend deployment guidance](../backend/DEPLOYMENT.md#public-https-authentication-deployment) before deploying.

Set `VITE_API_BASE_URL` in the frontend build environment to the public HTTPS backend origin. Vite embeds this value at build time, so rebuild after changing it. Never put secrets in frontend environment variables. In the backend deployment, set `FRONTEND_URL` and `BACKEND_URL` to the exact public HTTPS origins; add only any additional trusted frontend origins to `CORS_ORIGINS`. The public catalog and account features require the backend and database to be reachable.

## Run locally

```sh
npm install
npm run dev
```

Set up and start the backend separately from the `backend` directory. Configure the backend's database, JWT, and email settings before using account registration and OTP verification.

## Administrator access

Set `ADMIN_EMAIL` in the backend environment to the authorized Gmail address and configure the Google OAuth client. The configured owner must sign in through Google; customer password/OTP and other supported social sign-in flows remain available. A Google-linked account is not automatically granted administrator privileges. After the owner has completed Google sign-in once, explicitly provision that existing account from the backend directory with:

```sh
node scripts/promote-super-admin.js --confirm
```

`SUPER_ADMIN_EMAIL` is still accepted as a legacy environment-variable name when `ADMIN_EMAIL` is not set. Never put administrator credentials or provider secrets in frontend environment variables.

## Validate

```sh
npm run build
npm run lint
npm test
```

Frontend tests use Vitest with jsdom and React Testing Library. The focused Admin dashboard tests cover Security Audit loading, empty, success, error, filtering, timestamp formatting, and sensitive-field rendering.
