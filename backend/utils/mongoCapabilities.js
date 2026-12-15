const transactionCapabilityFromHello = (hello) => {
    const deployment = hello?.msg === 'isdbgrid'
        ? 'sharded'
        : hello?.setName
            ? 'replica-set'
            : 'standalone';
    const maxWireVersion = Number(hello?.maxWireVersion);
    const supportsTransactions = deployment === 'replica-set'
        ? Number.isFinite(maxWireVersion) && maxWireVersion >= 7
        : deployment === 'sharded'
            ? Number.isFinite(maxWireVersion) && maxWireVersion >= 8
            : false;

    return {
        deployment,
        supportsTransactions,
        maxWireVersion: Number.isFinite(maxWireVersion) ? maxWireVersion : null,
        message: supportsTransactions
            ? 'MongoDB transactions are supported.'
            : 'This MongoDB deployment does not support transactions.',
    };
};

module.exports = { transactionCapabilityFromHello };
