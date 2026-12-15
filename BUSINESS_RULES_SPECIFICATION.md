# Business Rules Specification: Finance and Delivery & Logistics

**Status:** Draft for platform-owner decisions  
**Scope:** Business decisions and technical implications only. This document does not authorize or implement payout, refund, or logistics policy.

## 1. Current implementation

The application already has a single React/Vite frontend and Express/Mongoose backend. Existing identity is stored in `Staff`; current persisted roles are `admin`, `buyer`, and `seller`. Super Admin access is additionally tied to the configured owner identity and Google authentication. The frontend uses authenticated API requests; sensitive authorization must continue to be enforced by the backend.

Existing commerce capabilities that can be extended:

- `Payment` stores M-Pesa payment state (`initiating`, `pending`, `completed`, `failed`) and provider identifiers.
- `Order` is currently declared in `backend/server.js`. It stores buyer, seller, product, payment state, shipping method/fee, tracking number, estimated delivery time, shipping status, and shipping history.
- Shipping status transitions and shipping-method validation are in `backend/utils/shipping.js`. Current shipment updates are Super-Admin-only.
- `ShippingMethod` stores a configured fee and delivery-day range.
- `AdminAuditLog` records administrative actions.
- Existing backend APIs cover buyer checkout, seller order visibility/status changes, M-Pesa callbacks, shipping-method management, and Super Admin analytics.

Not found in the inspected implementation: a seller settlement ledger, seller payout API, refund workflow/model, delivery assignment/driver model, or support-ticket workflow. The admin dashboard explicitly marks payouts unavailable. Existing M-Pesa payment collection and shipping status updates must not be presented as payout/refund or delivery-assignment functionality.

## 2. Decision and approval register

Recommendations below are options for owner consideration, not active rules. An item remains blocked until its **Approved decision** is completed by the platform owner. Where a listed choice affects money, eligibility, or liability, backend behavior must not be inferred from a UI choice or default.

### Cross-role governance

| ID | Owner decision required | Options to consider | Non-binding recommendation | Approved decision |
|---|---|---|---|---|
| R-01 | Which staff roles will exist, and may an account hold more than one? | Separate `logistics`, `support`, and `finance` roles; combined roles; single-role or multi-role accounts | Keep narrowly scoped roles and provision privileged roles through an authorized invitation/assignment flow, not public registration. | **Pending** |
| R-02 | Who may create, change, suspend, or remove those staff assignments, and what does a non-owner `admin` role control? | Super Admin only; delegated staff administrator with limited scope; no delegated administrator | Keep platform-wide Super Admin access exclusive to the configured owner; explicitly scope any delegated administrator. | **Pending** |
| R-03 | What customer/order data may Support access, and what case service levels/escalation rules apply? | Assigned cases only; queue/team scope; all customer records; defined response/escalation targets | Scope access to assigned cases and the minimum data needed; define operational targets before measuring or enforcing them. | **Pending** |

### Finance

| ID | Owner decision required | Options to consider | Non-binding recommendation | Approved decision |
|---|---|---|---|---|
| F-01 | Who may approve seller payouts? | Finance role; Super Admin; both; another named authority | Finance prepares/reviews requests; Super Admin retains exceptional platform-wide authority. | **Pending** |
| F-02 | How many approvals are required? | One approval; two independent approvals; tiered by amount/risk | If dual approval is selected, prohibit self-approval and record each approver separately. | **Pending** |
| F-03 | When may a seller request payout? | Available balance only; completed and paid orders after a return/dispute window; verified seller/KYC plus additional reserves; other criteria | Use only settled, provider-confirmed funds and show the eligibility calculation to the seller. The settlement/hold period still needs owner selection. | **Pending** |
| F-04 | How is marketplace commission calculated? | Fixed percentage; fixed amount; category/product rate; tiered rates; no commission | Configure rates rather than embedding them in code. Owner must define the calculation basis, coupon/discount treatment, delivery-fee treatment, rounding, and any tax/processor-fee treatment. | **Pending** |
| F-05 | Who may approve customer refunds? | Finance; Super Admin; Support within an approved limit; combinations | Keep refund execution separate from customer-support recommendations. | **Pending** |
| F-06 | Must refunds receive Super Admin approval? | Always; only over a threshold; only for exceptions; no | If delegated authority is approved, enforce its limits on the backend and audit overrides. | **Pending** |
| F-07 | May Support recommend a refund? | No; recommendation only; recommendation plus limited approval authority | Recommendation-only is the safest starting option; Support should not trigger payment-provider refunds unless explicitly authorized. | **Pending** |
| F-08 | What happens when payment fails or remains pending? | Keep order pending; cancel after a defined timeout; allow retry; release reserved inventory; other | Continue to treat provider-confirmed status as authoritative. Define timeout, retry, order transition, and inventory-reservation behavior together. | **Pending** |
| F-09 | How are duplicate or conflicting payment notifications handled? | Idempotently ignore exact replays; reconcile conflicts with provider; manual review | Never create a second collection, refund, or settlement from a replay. Record/reconcile conflicts and do not infer payment success from a client response. | **Pending** |
| F-10 | What is the minimum payout amount? | No minimum; fixed amount; configurable amount | Store as a validated marketplace setting, with an explicit currency and effective date. | **Pending** |
| F-11 | What are payout timing, fees, currency, and destination rules? | On demand; scheduled; provider-defined; owner-defined; seller or platform bears fees | Confirm supported disbursement provider, KES-only or multi-currency behavior, destination verification, fee allocation, and processing schedule before enabling requests. | **Pending** |
| F-12 | What refund amounts and adjustments are allowed? | Full only; partial; item-level; shipping included/excluded; coupon/commission reversal rules | Define amount ceilings against the captured payment and specify how a refund changes commission, seller payable balance, coupon redemption, and order state. | **Pending** |
| F-13 | What happens to seller balances after refunds, chargebacks, or negative balances? | Reserve future proceeds; seller repayment; platform loss; manual review | Use explicit ledger adjustments; do not silently create a negative payout or alter historical entries. | **Pending** |

### Delivery & Logistics

| ID | Owner decision required | Options to consider | Non-binding recommendation | Approved decision |
|---|---|---|---|---|
| L-01 | Who assigns delivery personnel? | Central logistics staff; seller; automated carrier integration; shared responsibility | Start with an explicitly authorized dispatcher role if a central team is intended. | **Pending** |
| L-02 | May sellers assign their own delivery personnel? | Never; for their orders only; only approved carriers; configurable by seller/order | If permitted, limit assignment to the seller's own orders and approved delivery identities. | **Pending** |
| L-03 | May Super Admin assign or reassign deliveries? | Yes; only exceptional cases; no | If allowed, log the reason and preserve previous assignment history. | **Pending** |
| L-04 | May delivery personnel accept or reject an assignment? | Accept only; accept/reject with reason; automatic assignment | If rejection is allowed, require a reason and return the order to an authorized reassignment queue. | **Pending** |
| L-05 | Who pays delivery fees? | Buyer; seller; platform; split; promotion-dependent | Make payer and any subsidy explicit at checkout; do not assume the existing shipping fee implies who ultimately bears it. | **Pending** |
| L-06 | How are delivery charges calculated? | Existing configured flat fee; distance/zone; weight/size; carrier quote; hybrid | Reuse existing shipping methods where applicable, but decide whether their fee/day-range model is sufficient before adding calculation rules. | **Pending** |
| L-07 | What happens when delivery fails? | Retry; customer contact; return to seller; cancel/refund; exception queue | Require a reason-coded exception and a separately approved resolution path. | **Pending** |
| L-08 | What evidence confirms successful delivery? | Recipient PIN/OTP; signature; photo; GPS/time; carrier confirmation; combination | Minimize personal data; specify acceptable evidence and retention/access before collecting it. | **Pending** |
| L-09 | Who may change delivery/order status? | Assigned delivery person; logistics staff; seller; Super Admin; constrained combinations | Restrict updates to assigned work and valid state transitions; reserve audited override for the selected authority. | **Pending** |
| L-10 | How are returned or undelivered products handled? | Return to seller; warehouse return; redelivery; disposal; refund/replacement workflow | Define custody, stock restoration, buyer communication, costs/liability, and when order/refund state may change. | **Pending** |
| L-11 | What are assignment eligibility, delivery attempts, and service levels? | Defined operating hours/regions; attempt limits; time windows; carrier-specific rules | Document service areas, attempt count, delivery windows, and escalation ownership before automating assignment or failure handling. | **Pending** |
| L-12 | Who is liable for loss, damage, or late delivery? | Seller; platform; carrier; case-by-case; contract-dependent | Link claims to an auditable exception/claims process; do not encode liability until approved. | **Pending** |

### Approval record

For each decision, record the selected option, any numeric values or limits, approver name/role, approval date, and effective date. A broad approval such as “use the recommendation” must identify the decision IDs it covers. Rejected or deferred items remain disabled rather than receiving implicit defaults.

## 3. Proposed workflows (pending policy approval)

The paths below describe technical states and approval gates. Bracketed steps cannot be activated until the corresponding owner decisions above are approved.

### Seller payout

```text
Seller requests payout
  -> backend verifies seller identity and computes eligible balance [F-03]
  -> request is queued; no funds are sent
  -> authorized approver(s) review request [F-01, F-02]
  -> approved request is sent to configured payout provider [F-11]
  -> provider result is verified and deduplicated [F-09]
  -> append payout/fee/commission ledger entries [F-04, F-10, F-11]
  -> notify seller and retain immutable audit history

Rejected / failed / ambiguous provider result
  -> preserve request and ledger history
  -> mark the appropriate non-paid state; reconcile or escalate
  -> never show a payout as completed without provider confirmation
```

### Customer refund

```text
Customer submits refund request against an owned order/payment
  -> validate paid amount, remaining refundable amount, and request idempotency
  -> Support may review/recommend only if approved [F-05, F-07]
  -> authorized finance/Super Admin decision [F-05, F-06, F-12]
  -> submit refund to the original payment provider where supported
  -> verify provider outcome; update payment/order and append ledger entries
  -> notify customer/seller; audit requester, reviewer, amount, and provider reference

Rejected / provider failure / partial result
  -> preserve request and provider response state
  -> do not mark refunded until verified
  -> follow approved retry, escalation, and seller-balance rules [F-08, F-13]
```

### Payment failure and callback replay

```text
Checkout -> provider collection request -> pending payment/order
  -> callback received
  -> verify provider status and correlate to the existing payment
  -> exact replay: no duplicate state or ledger effect [F-09]
  -> conflicting/missing provider data: reconciliation/exception; no assumed success
  -> confirmed success: mark paid once
  -> confirmed failure/timeout: apply approved order and inventory behavior [F-08]
```

### Delivery assignment and completion

```text
Order becomes eligible for fulfillment [eligibility criteria pending]
  -> authorized dispatcher/seller assigns a delivery person [L-01, L-02, L-03]
  -> delivery person accepts or rejects [L-04]
  -> assigned person updates valid shipment states with reason/history [L-09]
  -> delivery is confirmed with approved evidence [L-08]
  -> buyer is notified; order/shipping history is updated

Failed attempt / exception
  -> record time, actor, reason, and permitted evidence
  -> retry, reassign, resolve, or return according to approved policy [L-07, L-10, L-11, L-12]
  -> any refund/stock/financial adjustment uses the separate approved finance flow
```

## 4. Database implications

These are proposed technical structures, not final schema decisions:

- **Payments:** Preserve existing `Payment` and `Order` identifiers/statuses. Add a provider-event record with a unique provider event/correlation key and verification outcome if needed for durable callback deduplication and reconciliation. Do not trust callback payload alone.
- **Seller accounting:** Add append-only seller ledger entries for captured funds, approved commission, refunds, adjustments, and provider-confirmed payouts. A displayed balance should be derived from ledger entries or reconciled against them, not treated as an unaudited mutable source of truth.
- **Payout requests:** Add a request record containing seller, requested amount/currency, eligibility calculation reference, approval history, state, idempotency key, provider reference, and timestamps. Do not store secrets or mark it paid before provider confirmation.
- **Refund requests:** Add order/payment references, requested and approved amounts, line-item scope if allowed, reason, decision history, provider refund reference/state, idempotency, and audit metadata. Partial/full behavior remains blocked on F-12.
- **Delivery assignments:** Add an assignment/history structure linked to an order and `Staff` or carrier identity, recording assigner, assignee, acceptance/rejection, state changes, reasons, timestamps, and approved proof metadata. Existing `Order.shippingHistory` can remain the customer-visible shipment history; do not overload it as the full assignment/audit ledger.
- **Existing orders and shipping:** Extend the existing order workflow in place. Preserve `shippingMethod`, `shippingFee`, `trackingNumber`, `estimatedDeliveryAt`, `shippingStatus`, and history. Add optional fields/models with backward-compatible defaults; do not rewrite existing order records to guess a delivery owner.
- **Roles/audit:** Add staff roles only after approval of the role/authority matrix. Keep current `admin`, `buyer`, and `seller` accounts valid. Record financial and delivery actions with actor, target, action, result, and correlation ID; avoid storing bank credentials or unnecessary customer proof data.
- **Migration:** Use additive migrations/indexes, dry-run reporting, and rollback planning. Existing data has no payout or delivery-assignment history from which those records can safely be backfilled.

## 5. API and permission implications

Every action below must authenticate the user and authorize against current database records, not client-supplied role, seller ID, order ownership, or UI visibility.

| Capability | Proposed permission boundary | Business decision dependency |
|---|---|---|
| Request payout | Authenticated seller may request only for their own eligible funds; no direct provider payout from the client | F-03, F-10, F-11 |
| Review/approve payout | Finance/Super Admin or other explicitly approved authority; enforce independent approvals if selected | F-01, F-02 |
| View financial records | Seller sees own ledger; Finance sees permitted operational scope; Super Admin platform-wide; Support receives only necessary case context | F-01, F-05 |
| Request refund | Customer may request only against their own order/payment and within approved amount/time limits | F-08, F-12 |
| Recommend refund | Support can add a recommendation only if approved; cannot call provider refund or change paid/refunded state | F-05, F-06, F-07 |
| Execute refund | Only approved finance authority; server validates provider state, remaining amount, and idempotency | F-05, F-06, F-12 |
| Assign/reassign delivery | Only the approved dispatcher/Super Admin/seller scopes; restrict seller to owned orders if permitted | L-01, L-02, L-03 |
| Accept/reject assignment | Assigned delivery identity only, with allowed transitions and required reason | L-04, L-09 |
| Update shipment/delivery | Assigned person or approved operations authority only; validate transition server-side and append history | L-08, L-09 |
| Resolve failed/returned delivery | Separate permission and explicit transitions; no implicit refund or inventory restock | L-07, L-10, L-12 |

Proposed APIs should be version-compatible additions to the existing Express API. Examples include seller payout requests/ledger reads, finance queues/decisions, customer refund requests, support recommendations, and dispatch/assignment actions. These names are illustrative; endpoint contracts should be designed after decisions are approved. All mutation endpoints need validation, idempotency for retried external operations, explicit error responses, and audit records.

## 6. Security, reliability, and testing requirements

- Enforce least privilege on every backend route; frontend role guards are supplementary only.
- Do not allow self-approval when the approved policy requires independent approvers. Protect owner/Super Admin authority and record overrides.
- Verify payment and payout results server-to-server with the provider. Authenticate callbacks where supported, correlate them to existing transactions, and process repeated callbacks idempotently.
- Use server-generated idempotency keys or validate client keys for retries; use database uniqueness and atomic state transitions to prevent duplicate financial effects.
- Store monetary amounts in a consistent minor-unit representation or use an equally precise, reviewed strategy. Record currency, rounding, and policy version with each calculation.
- Keep financial and delivery histories append-only or otherwise tamper-evident; use MongoDB transactions where available and define safe behavior when transaction support is unavailable.
- Protect payout destination details and delivery evidence; restrict access, redact logs, set retention rules, and avoid storing sensitive evidence unless the owner approves its collection.
- Test external payments and payouts only in provider sandbox environments. Keep sandbox and production credentials/configuration separate. Never fabricate successful callbacks or payout records.
- Add tests for authorization boundaries, ownership isolation, approval counts, state transitions, callback replay/conflicts, provider failures, concurrent requests, audit entries, and legacy buyer/seller/admin behavior.

## 7. Approval gate and independent dashboard work

Finance and Logistics workflow implementation is blocked until the platform owner explicitly approves the applicable decision IDs and any numeric values. Approval of one workflow does not approve other workflows.

Existing Super Admin and buyer/seller dashboard functionality can continue independently where requirements are already concrete and do not depend on these unapproved rules. This specification does not authorize placeholder financial figures, mock payout/refund states, or speculative delivery controls.

**No finance or delivery business rule has been selected in this draft.**
