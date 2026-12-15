const assert = require("node:assert/strict");
const { test } = require("node:test");
const { calculateCommissionMinorUnits } = require("../utils/commission");

test("calculates a 5 percent marketplace commission without floating-point accounting", () => {
  const result = calculateCommissionMinorUnits({
    unitPrice: 100,
    quantity: 2,
    discountAmount: 0,
    commissionBasis: "sale_excluding_discount",
    commissionRateBasisPoints: 500,
  });
  assert.deepEqual(result, {
    grossAmountMinor: 20000,
    commissionAmountMinor: 1000,
    sellerNetAmountMinor: 19000,
  });
});

test("supports sale-value commission and configurable commission basis", () => {
  const sale = calculateCommissionMinorUnits({
    unitPrice: 100,
    quantity: 1,
    discountAmount: 10,
    commissionBasis: "sale",
    commissionRateBasisPoints: 500,
  });
  const netOfDiscount = calculateCommissionMinorUnits({
    unitPrice: 100,
    quantity: 1,
    discountAmount: 10,
    commissionBasis: "sale_excluding_discount",
    commissionRateBasisPoints: 500,
  });
  assert.equal(sale.commissionAmountMinor, 500);
  assert.equal(netOfDiscount.commissionAmountMinor, 450);
});
