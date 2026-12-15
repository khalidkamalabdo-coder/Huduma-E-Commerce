const parseNumber = (value) => (
    (typeof value === 'number' || typeof value === 'string') && String(value).trim() !== ''
        ? Number(value)
        : Number.NaN
);

const normalizeShippingMethod = (input = {}, existing = {}) => {
    const name = String(input.name ?? existing.name ?? '').trim();
    const description = String(input.description ?? existing.description ?? '').trim();
    const fee = parseNumber(input.fee ?? existing.fee);
    const minDeliveryDays = parseNumber(input.minDeliveryDays ?? existing.minDeliveryDays);
    const maxDeliveryDays = parseNumber(input.maxDeliveryDays ?? existing.maxDeliveryDays);
    const isActive = input.isActive ?? existing.isActive ?? true;

    if (!name || name.length > 80 || description.length > 300 ||
        !Number.isFinite(fee) || fee < 0 || fee > 1_000_000 ||
        !Number.isSafeInteger(minDeliveryDays) || minDeliveryDays < 0 || minDeliveryDays > 90 ||
        !Number.isSafeInteger(maxDeliveryDays) || maxDeliveryDays < minDeliveryDays || maxDeliveryDays > 90 ||
        typeof isActive !== 'boolean') {
        return null;
    }

    return { name, description, fee: Math.round(fee * 100) / 100, minDeliveryDays, maxDeliveryDays, isActive };
};

const canTransitionShippingStatus = (currentStatus, nextStatus) => {
    const transitions = {
        pending: ['dispatched'],
        dispatched: ['in_transit', 'out_for_delivery', 'exception', 'delivered'],
        in_transit: ['out_for_delivery', 'exception', 'delivered'],
        out_for_delivery: ['exception', 'delivered'],
        exception: ['in_transit', 'out_for_delivery', 'delivered'],
        delivered: [],
        cancelled: [],
    };
    return Boolean(transitions[currentStatus]?.includes(nextStatus));
};

module.exports = {
    canTransitionShippingStatus,
    normalizeShippingMethod,
};
