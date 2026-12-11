import { IdentityError, type Identity, type Staff } from './identity.ts';

export type Credential = { purpose: 'session' | 'revocation'; token: string };
export type CredentialStore = {
  read: () => Promise<Credential | null>;
  write: (credential: Credential) => Promise<void>;
  clear: () => Promise<void>;
};

export type SessionView =
  | { kind: 'checking' | 'locked' | 'exchanging' | 'signingOut' }
  | { kind: 'signIn'; message?: string }
  | { kind: 'unavailable'; message: string }
  | { kind: 'profile'; staff: Staff };

function denied(error: unknown) {
  return error instanceof IdentityError && (error.status === 401 || error.status === 403);
}

const disconnected = 'Connect to the internet and try again. Your assignment is hidden until it can be verified.';

/** Serialize credential changes; only the currently visible app generation can publish a profile. */
export function sessionController(api: Identity, store: CredentialStore) {
  let state: SessionView = { kind: 'checking' };
  let active = false;
  let generation = 0;
  let queue = Promise.resolve();
  let refreshQueued = false;
  let signingOut = false;
  const subscribers = new Set<() => void>();
  function show(next: SessionView) {
    state = next;
    for (const notify of subscribers) notify();
  }
  function run(task: (publish: (view: SessionView) => void) => Promise<void>) {
    const epoch = generation;
    function publish(view: SessionView) {
      if (active && epoch === generation) show(view);
    }
    queue = queue.then(() => task(publish)).catch(() => {
      publish({ kind: 'unavailable', message: disconnected });
    });
    return queue;
  }
  async function finishLogout(credential: Credential) {
    try {
      await api.revoke(credential.token);
    } catch (error) {
      if (!(error instanceof IdentityError && error.status === 401)) throw error;
    }
    await store.clear();
    signingOut = false;
  }
  async function validate(publish: (view: SessionView) => void) {
    const stored = await store.read();
    if (!stored) {
      signingOut = false;
      publish({kind: 'signIn'});
      return;
    }
    if (stored.purpose === 'revocation' || signingOut) {
      signingOut = true;
      try {
        if (stored.purpose !== 'revocation') await store.write({ ...stored, purpose: 'revocation' });
        await finishLogout(stored);
        publish({kind: 'signIn'});
      } catch {
        publish({kind: 'unavailable', message: 'Sign-out is pending. Reconnect to end this session.'});
      }
      return;
    }
    try {
      const staff = await api.me(stored.token);
      publish({kind: 'profile', staff});
    } catch (error) {
      if (!denied(error)) throw error;
      await store.clear();
      publish({kind: 'signIn', message: 'Your session has ended. Request a new access code.'});
    }
  }
  return {
    subscribe(callback: () => void) {
      subscribers.add(callback);
      return () => { subscribers.delete(callback); };
    },
    snapshot: () => state,
    activate() {
      active = true;
      generation++;
      show({kind: 'checking'});
      return run(validate);
    },
    lock() {
      active = false;
      generation++;
      show({kind: 'locked'});
    },
    disconnected() {
      if (!active) return;
      generation++;
      show({kind: 'unavailable', message: signingOut ? 'Sign-out is pending. Reconnect to end this session.' : disconnected});
    },
    refresh() {
      if (!active || refreshQueued || state.kind !== 'profile') return queue;
      refreshQueued = true;
      return run(validate).finally(() => { refreshQueued = false; });
    },
    signIn(code: string) {
      if (!active || state.kind !== 'signIn' || !code.trim()) return queue;
      show({kind: 'exchanging'});
      return run(async publish => {
        let token: string;
        try {
          token = await api.exchange(code.trim());
        } catch (error) {
          const message = error instanceof IdentityError && error.status === 429
            ? 'Too many attempts. Wait before trying again.'
            : denied(error) || (error instanceof IdentityError && error.status === 400)
              ? 'This code cannot be used. Ask your administrator for a new code.'
              : 'Sign-in could not be confirmed. Check your connection. If the code was used, request a new one.';
          publish({kind: 'signIn', message});
          return;
        }
        try {
          await store.write({purpose: 'session', token});
        } catch {
          await api.revoke(token).catch(() => undefined);
          publish({kind: 'unavailable', message: 'Secure storage is unavailable. Try again, or ask your administrator to end this session.'});
          return;
        }
        await validate(publish);
      });
    },
    signOut() {
      if (!active || (state.kind !== 'profile' && state.kind !== 'unavailable')) return queue;
      generation++;
      signingOut = true;
      show({kind: 'signingOut'});
      return run(validate);
    },
  };
}
