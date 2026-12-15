const crypto = require('node:crypto');

const STATE_TTL_MS = 10 * 60 * 1000;
const SESSION_KEY = 'googleOAuthState';

const statesMatch = (expected, actual) => {
    if (typeof expected !== 'string' || typeof actual !== 'string') return false;
    const expectedBuffer = Buffer.from(expected);
    const actualBuffer = Buffer.from(actual);
    return expectedBuffer.length === actualBuffer.length &&
        crypto.timingSafeEqual(expectedBuffer, actualBuffer);
};

function createGoogleOAuthStateStore({ now = Date.now } = {}) {
    return {
        store(req, _providedState, _meta, callback) {
            if (!req.session) {
                return callback(new Error('Google OAuth requires session support.'));
            }

            const state = crypto.randomBytes(32).toString('hex');
            req.session[SESSION_KEY] = {
                value: state,
                expiresAt: now() + STATE_TTL_MS,
            };
            return callback(null, state);
        },

        verify(req, providedState, _meta, callback) {
            if (!req.session) {
                return callback(new Error('Google OAuth requires session support.'));
            }

            const storedState = req.session[SESSION_KEY];
            delete req.session[SESSION_KEY];
            if (
                !storedState ||
                !Number.isFinite(storedState.expiresAt) ||
                storedState.expiresAt <= now() ||
                !statesMatch(storedState.value, providedState)
            ) {
                return callback(null, false, {
                    message: 'Unable to verify Google OAuth state.',
                });
            }

            return callback(null, true);
        },
    };
}

module.exports = createGoogleOAuthStateStore;
