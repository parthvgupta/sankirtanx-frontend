import assert from 'node:assert/strict';
import { test } from 'node:test';
import { identityClient, IdentityError, identityOrigin } from '../src/identity.ts';
import { sessionController } from '../src/session.ts';

const staff = {staffId: 'staff-fixture', roleId: 2, locationId: 6};
const token = 'synthetic-session-token';
function setup(overrides = {}) {
  let credential = null;
  const store = {
    read: async () => credential,
    write: async value => { credential = value; },
    clear: async () => { credential = null; },
  };
  const api = {
    exchange: async () => token,
    me: async () => staff,
    revoke: async () => {},
    ...overrides,
  };
  return {store, api, app: sessionController(api, store)};
}

test('a code alone never displays a staff profile and a failed live check hides assignments', async () => {
  let calls = 0;
  const {app, api} = setup({exchange: async () => {calls++; return token;}, me: async () => {throw new Error('offline');}});
  await app.activate();
  await Promise.all([app.signIn('fixture'), app.signIn('fixture')]);
  assert.equal(calls, 1);
  assert.equal(app.snapshot().kind, 'unavailable');
  api.me = async () => staff;
  await app.activate();
  assert.deepEqual(app.snapshot(), {kind: 'profile', staff});
  api.me = async () => {throw new IdentityError(401);};
  await app.refresh();
  assert.equal(app.snapshot().kind, 'signIn');
});

test('a foreground result arriving after a lock cannot re-open the profile', async () => {
  const {app, api} = setup();
  await app.activate();
  await app.signIn('one use');
  const {promise, resolve} = Promise.withResolvers();
  api.me = async () => promise;
  const refresh = app.refresh();
  app.lock();
  resolve(staff);
  await refresh;
  assert.deepEqual(app.snapshot(), {kind: 'locked'});
});

test('interrupted sign-out persists across process restarts until signed out on the server', async () => {
  const {app, api, store} = setup();
  await app.activate();
  await app.signIn('one use');
  api.revoke = async () => {throw new Error('offline');};
  await app.signOut();
  assert.equal(app.snapshot().kind, 'unavailable');
  const reopened = sessionController(api, store);
  let profileCalls = 0;
  api.me = async () => {profileCalls++; return staff;};
  api.revoke = async () => {throw new IdentityError(401);};
  await reopened.activate();
  assert.equal(profileCalls, 0);
  assert.equal(await store.read(), null);
  assert.deepEqual(reopened.snapshot(), {kind: 'signIn'});
});

test('only an HTTPS origin or a local development loopback is accepted', () => {
  assert.equal(identityOrigin('https://identity.example.test/', false), 'https://identity.example.test');
  assert.equal(identityOrigin('http://10.0.2.2:4100', true), 'http://10.0.2.2:4100');
  for (const origin of ['http://10.0.2.2:4100','https://identity.example.test/path','https://user@host/','file:///tmp/q']) {
    assert.throws(() => identityOrigin(origin, false));
  }
  assert.throws(() => identityOrigin('http://public.example.test', true));
});

test('credentials are confined to the expected request, with redirect following and cookies disabled', async () => {
  const requests = [];
  const api = identityClient(() => 'https://example.test', async (url, init) => {
    requests.push({url, init});
    const payload = url.endsWith('/auth/me') ? staff : {token};
    return new Response(JSON.stringify(payload), {status: 200});
  });
  assert.equal(await api.exchange('access-code-fixture'), token);
  assert.deepEqual(await api.me(token), staff);
  assert.equal(requests[0].url, 'https://example.test/auth/access-code');
  assert.deepEqual(JSON.parse(requests[0].init.body), {code: 'access-code-fixture'});
  assert.equal(requests[0].init.headers.Authorization, undefined);
  assert.equal(requests[1].init.headers.Authorization, 'Bearer ' + token);
  for (const {init} of requests) {
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
  }
  await assert.rejects(api.revoke(token), IdentityError); // a 200 is not a revocation acknowledgement
});

test('a malformed staff assignment cannot cross the API boundary', async () => {
  const client = identityClient(() => 'https://example.test', async () =>
    new Response(JSON.stringify({...staff, roleId: 'administrator'})));
  await assert.rejects(client.me(token), /Invalid staff assignment/);
});
