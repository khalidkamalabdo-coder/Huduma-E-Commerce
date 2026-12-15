module.exports = ({ windowMs, maxRequests, message }) => {
    const requestsByClient = new Map();
    const cleanup = setInterval(() => {
        const now = Date.now();
        for (const [client, record] of requestsByClient) {
            if (record.resetAt <= now) {
                requestsByClient.delete(client);
            }
        }
    }, Math.min(windowMs, 60_000));
    cleanup.unref();

    return (req, res, next) => {
        const now = Date.now();
        const client = req.ip || req.socket.remoteAddress || 'unknown';
        let record = requestsByClient.get(client);

        if (!record || record.resetAt <= now) {
            record = { count: 0, resetAt: now + windowMs };
            requestsByClient.set(client, record);
        }

        record.count += 1;
        if (record.count > maxRequests) {
            res.set('Retry-After', String(Math.ceil((record.resetAt - now) / 1000)));
            return res.status(429).json({ message });
        }
        return next();
    };
};
