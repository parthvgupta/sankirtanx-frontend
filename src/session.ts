import { IdentityError, type Identity, type Staff } from './identity.ts';
import { validateDetails, type StaffDetails } from './staff-details.ts';

type LocalProfile = { staffId: string; details: StaffDetails };
export type Credential =
  | { purpose: 'session'; token: string; profile?: LocalProfile }
  | { purpose: 'revocation'; token: string };
export type CredentialStore = {
  read: () => Promise<Credential | null>;
  write: (credential: Credential) => Promise<void>;
  clear: () => Promise<void>;
};

export type SessionView =
  | { kind: 'checking' | 'locked' | 'exchanging' | 'signingOut' }
  | { kind: 'signIn'; message?: string }
  | { kind: 'unavailable'; message: string }
  | { kind: 'signup'; staff: Staff; saving?: boolean; message?: string }
  | { kind: 'home'; staff: Staff; details: StaffDetails };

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
  async function validate(
    publish: (view: SessionView) => void,
    submission?: LocalProfile & { epoch: number },
  ) {
    const stored = await store.read();
    if (!stored) {
      signingOut = false;
      publish({kind: 'signIn'});
      return;
    }
    if (stored.purpose === 'revocation' || signingOut) {
      signingOut = true;
      let markerSaved = stored.purpose === 'revocation';
      if (!markerSaved) {
        try {
          await store.write({purpose: 'revocation', token: stored.token});
          markerSaved = true;
        } catch {
          // The server can still revoke this token if local storage is unavailable.
        }
      }
      try {
        await finishLogout(stored);
        publish({kind: 'signIn'});
      } catch {
        publish({kind: 'unavailable', message: markerSaved
          ? 'Sign-out is pending. Reconnect to end this session.'
          : 'Sign-out could not be confirmed. Retry here or ask your administrator to revoke access.'});
      }
      return;
    }
    try {
      const staff = await api.me(stored.token);
      if (submission && submission.staffId === staff.staffId) {
        if (!active || submission.epoch !== generation) return;
        try {
          await store.write({ purpose: 'session', token: stored.token,
            profile: { staffId: staff.staffId, details: submission.details } });
        } catch {
          publish({kind: 'signup', staff, message: 'Your details could not be saved on this device. Try again.'});
          return;
        }
        publish({kind: 'home', staff, details: submission.details});
      } else if (stored.profile?.staffId === staff.staffId) {
        publish({kind: 'home', staff, details: stored.profile.details});
      } else {
        if (stored.profile) await store.write({purpose: 'session', token: stored.token});
        publish({kind: 'signup', staff});
      }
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
      if (!active || refreshQueued || !(state.kind === 'home' || (state.kind === 'signup' && !state.saving))) return queue;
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
    completeSignup(input: StaffDetails) {
      if (!active || state.kind !== 'signup' || state.saving) return queue;
      const {details, errors} = validateDetails(input);
      if (Object.keys(errors).length) return queue;
      const {staff} = state;
      const epoch = ++generation;
      show({kind: 'signup', staff, saving: true});
      return run(publish => validate(publish, {staffId: staff.staffId, details, epoch}));
    },
    signOut() {
      if (!active || (state.kind !== 'signup' && state.kind !== 'home' && state.kind !== 'unavailable')) return queue;
      generation++;
      signingOut = true;
      show({kind: 'signingOut'});
      return run(validate);
    },
  };
}
