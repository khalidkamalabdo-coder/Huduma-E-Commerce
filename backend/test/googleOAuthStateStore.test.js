const assert = require('node:assert/strict');
const { test } = require('node:test');
const createGoogleOAuthStateStore = require('../utils/googleOAuthStateStore');

const storeState = (store, req) => new Promise((resolve, reject) => {
    store.store(req, undefined, {}, (error, state) => {
        if (error) reject(error);
        else resolve(state);
    });
});

const verifyState = (store, req, state) => new Promise((resolve, reject) => {
    store.verify(req, state, {}, (error, valid, info) => {
        if (error) reject(error);
        else resolve({ valid, info });
    });
});

test('Google OAuth state is session-bound, timing-safe, and single-use', async () => {
    const store = createGoogleOAuthStateStore();
    const req = { session: {} };
    const state = await storeState(store, req);

    assert.match(state, /^[a-f0-9]{64}$/);
    assert.equal((await verifyState(store, req, state)).valid, true);
    assert.equal((await verifyState(store, req, state)).valid, false);

    const mismatchedReq = { session: {} };
    const expected = await storeState(store, mismatchedReq);
    assert.equal((await verifyState(store, mismatchedReq, `${expected}0`)).valid, false);
    assert.equal(mismatchedReq.session.googleOAuthState, undefined);
});

test('Google OAuth state expires after the configured short lifetime', async () => {
    let currentTime = 1_000;
    const store = createGoogleOAuthStateStore({ now: () => currentTime });
    const req = { session: {} };
    const state = await storeState(store, req);

    currentTime += 10 * 60 * 1000;
    const result = await verifyState(store, req, state);
    assert.equal(result.valid, false);
    assert.match(result.info.message, /state/i);
});

test('Google OAuth state store requires an Express session', async () => {
    const store = createGoogleOAuthStateStore();
    await assert.rejects(storeState(store, {}), /session support/i);
    await assert.rejects(verifyState(store, {}, 'state'), /session support/i);
});
