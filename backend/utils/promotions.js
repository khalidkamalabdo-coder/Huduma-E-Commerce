const toMinorUnits = (value) => {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return null;
    const rawMinorUnits = amount * 100;
    const minorUnits = Math.round(rawMinorUnits);
    if (Math.abs(rawMinorUnits - minorUnits) > 1e-7) return null;
    return Number.isSafeInteger(minorUnits) ? minorUnits : null;
};

const fromMinorUnits = (minorUnits) => minorUnits / 100;

const nullablePositiveInteger = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : Number.NaN;
};

const normalizePromotion = (input = {}, existing = {}, now = new Date()) => {
    const code = String(input.code ?? existing.code ?? '').trim().toUpperCase();
    const name = String(input.name ?? existing.name ?? '').trim();
    const description = String(input.description ?? existing.description ?? '').trim();
    const discountType = String(input.discountType ?? existing.discountType ?? '');
    const rawValue = Number(input.discountValue ?? existing.discountValue);
    const discountValue = discountType === 'percentage'
        ? Math.round(rawValue * 100) / 100
        : rawValue;
    const minimumOrderAmount = toMinorUnits(input.minOrderAmount ?? existing.minOrderAmount ?? 0);
    const maximumDiscount = input.maxDiscountAmount === undefined
        ? existing.maxDiscountAmount ?? null
        : input.maxDiscountAmount === null || input.maxDiscountAmount === ''
            ? null
            : Number(input.maxDiscountAmount);
    const expiresAt = new Date(input.expiresAt ?? existing.expiresAt);
    const usageLimitValue = Object.prototype.hasOwnProperty.call(input, 'usageLimit')
        ? input.usageLimit
        : existing.usageLimit;
    const perCustomerLimitValue = Object.prototype.hasOwnProperty.call(input, 'perCustomerLimit')
        ? input.perCustomerLimit
        : existing.perCustomerLimit;
    const usageLimit = nullablePositiveInteger(usageLimitValue);
    const perCustomerLimit = nullablePositiveInteger(perCustomerLimitValue);
    const isActive = input.isActive ?? existing.isActive ?? true;

    if (!/^[A-Z0-9][A-Z0-9_-]{2,31}$/.test(code) ||
        !name || name.length > 80 || description.length > 300 ||
        !['percentage', 'fixed'].includes(discountType) ||
        !Number.isFinite(discountValue) ||
        (discountType === 'percentage' && (discountValue <= 0 || discountValue > 100)) ||
        (discountType === 'fixed' && (!Number.isSafeInteger(discountValue) || discountValue < 1 || discountValue > 1_000_000)) ||
        minimumOrderAmount === null || minimumOrderAmount < 0 ||
        (discountType === 'percentage' && maximumDiscount !== null &&
            (!Number.isSafeInteger(maximumDiscount) || maximumDiscount < 1 || maximumDiscount > 1_000_000)) ||
        (discountType === 'fixed' && maximumDiscount !== null) ||
        Number.isNaN(expiresAt.getTime()) ||
        (isActive && expiresAt <= now) ||
        Number.isNaN(usageLimit) || Number.isNaN(perCustomerLimit) ||
        typeof isActive !== 'boolean') {
        return null;
    }

    return {
        code,
        name,
        description,
        discountType,
        discountValue,
        minOrderAmount: fromMinorUnits(minimumOrderAmount),
        maxDiscountAmount: maximumDiscount,
        expiresAt,
        usageLimit,
        perCustomerLimit,
        isActive,
    };
};

const calculateDiscountMinorUnits = (promotion, subtotalMinorUnits) => {
    if (!Number.isSafeInteger(subtotalMinorUnits) || subtotalMinorUnits < 0) return null;

    const minimumOrderMinorUnits = toMinorUnits(promotion.minOrderAmount || 0);
    if (minimumOrderMinorUnits === null || subtotalMinorUnits < minimumOrderMinorUnits) return null;

    const subtotalWholeKes = Math.floor(subtotalMinorUnits / 100);
    let discountWholeKes = promotion.discountType === 'percentage'
        ? Math.round((subtotalMinorUnits * Number(promotion.discountValue)) / 10_000)
        : Number(promotion.discountValue);
    if (promotion.maxDiscountAmount !== null && promotion.maxDiscountAmount !== undefined) {
        discountWholeKes = Math.min(discountWholeKes, Number(promotion.maxDiscountAmount));
    }
    discountWholeKes = Math.min(discountWholeKes, subtotalWholeKes);
    if (!Number.isSafeInteger(discountWholeKes) || discountWholeKes < 1) return null;
    return discountWholeKes * 100;
};

const allocateDiscountMinorUnits = (lines, discountMinorUnits) => {
    if (!Array.isArray(lines) || !lines.length ||
        !Number.isSafeInteger(discountMinorUnits) ||
        discountMinorUnits < 0 || discountMinorUnits % 100 !== 0) {
        return null;
    }
    const subtotals = lines.map((line) => Number(line.subtotalMinorUnits));
    if (subtotals.some((subtotal) => !Number.isSafeInteger(subtotal) || subtotal < 0)) return null;
    const discountWholeKes = discountMinorUnits / 100;
    const capacities = subtotals.map((subtotal) => Math.floor(subtotal / 100));
    if (discountWholeKes > capacities.reduce((sum, capacity) => sum + capacity, 0)) return null;

    const subtotalTotal = subtotals.reduce((sum, subtotal) => sum + subtotal, 0);
    if (discountWholeKes && subtotalTotal <= 0) return null;

    const allocations = subtotals.map((subtotal, index) => {
        const exactShare = subtotalTotal ? discountWholeKes * subtotal / subtotalTotal : 0;
        const wholeShare = Math.min(capacities[index], Math.floor(exactShare));
        return { amount: wholeShare, remainder: exactShare - Math.floor(exactShare), index };
    });
    let unallocated = discountWholeKes - allocations.reduce((sum, item) => sum + item.amount, 0);
    const priority = allocations.slice().sort((left, right) =>
        right.remainder - left.remainder || left.index - right.index
    );
    while (unallocated > 0) {
        let allocatedThisPass = false;
        for (const item of priority) {
            if (item.amount >= capacities[item.index]) continue;
            item.amount += 1;
            unallocated -= 1;
            allocatedThisPass = true;
            if (unallocated === 0) break;
        }
        if (!allocatedThisPass) return null;
    }
    const result = Array(lines.length).fill(0);
    for (const item of allocations) result[item.index] = item.amount * 100;
    return result;
};

const paymentTotalMinorUnits = ({ unitPrice, quantity, shippingFee = 0, discountAmount = 0 }) => {
    const unitPriceMinorUnits = toMinorUnits(unitPrice);
    const shippingMinorUnits = toMinorUnits(shippingFee);
    const discountMinorUnits = toMinorUnits(discountAmount);
    if (unitPriceMinorUnits === null || shippingMinorUnits === null ||
        discountMinorUnits === null || !Number.isSafeInteger(quantity) || quantity < 1) {
        return null;
    }
    const total = unitPriceMinorUnits * quantity + shippingMinorUnits - discountMinorUnits;
    return Number.isSafeInteger(total) ? total : null;
};

const isSupportedMpesaTotal = (totalMinorUnits) => (
    Number.isSafeInteger(totalMinorUnits) &&
    totalMinorUnits % 100 === 0 &&
    totalMinorUnits >= 100 &&
    totalMinorUnits <= 15_000_000
);

module.exports = {
    allocateDiscountMinorUnits,
    calculateDiscountMinorUnits,
    fromMinorUnits,
    isSupportedMpesaTotal,
    normalizePromotion,
    paymentTotalMinorUnits,
    toMinorUnits,
};
