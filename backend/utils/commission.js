const calculateCommissionMinorUnits = ({
  unitPrice,
  quantity,
  discountAmount = 0,
  commissionBasis = "sale_excluding_discount",
  commissionRateBasisPoints = 500,
}) => {
  const unitMinor = Number.isFinite(Number(unitPrice))
    ? Math.round(Number(unitPrice) * 100)
    : 0;
  const quantityValue = Number(quantity);
  const discountMinor = Number.isFinite(Number(discountAmount))
    ? Math.round(Number(discountAmount) * 100)
    : 0;
  if (!Number.isSafeInteger(unitMinor) || unitMinor < 0 ||
      !Number.isSafeInteger(quantityValue) || quantityValue < 1 ||
      !Number.isSafeInteger(discountMinor) || discountMinor < 0 ||
      !Number.isSafeInteger(Number(commissionRateBasisPoints)) ||
      Number(commissionRateBasisPoints) < 0 ||
      Number(commissionRateBasisPoints) > 10000) {
    return null;
  }

  const saleMinor = unitMinor * quantityValue;
  if (!Number.isSafeInteger(saleMinor)) return null;
  const grossAmountMinor = commissionBasis === "sale"
    ? saleMinor
    : Math.max(0, saleMinor - discountMinor);
  const commissionAmountMinor = Math.round((grossAmountMinor * commissionRateBasisPoints) / 10000);
  if (!Number.isSafeInteger(commissionAmountMinor)) return null;
  return {
    grossAmountMinor,
    commissionAmountMinor,
    sellerNetAmountMinor: grossAmountMinor - commissionAmountMinor,
  };
};

module.exports = { calculateCommissionMinorUnits };
