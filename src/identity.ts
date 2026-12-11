/** These values describe a staff assignment. The server authorizes every operation. */
export type Staff = { staffId: string; roleId: number; locationId: number };

export class IdentityError extends Error {
  readonly status: number;
  constructor(status: number) {
    super('Identity request failed');
    this.status = status;
  }
}

export function identityOrigin(value: string | undefined, development: boolean): string {
  if (!value) throw new Error('Missing identity origin');
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]', '10.0.2.2'].includes(url.hostname);
  if (
    url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
    !(url.protocol === 'https:' || (development && local && url.protocol === 'http:'))
  ) throw new Error('Invalid identity origin');
  return url.origin;
}

export function validToken(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 16 && value.length <= 1500 &&
    /^[A-Za-z0-9/+=._~%-]+$/.test(value);
}

function positiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

type Transport = (url: string, options: RequestInit) => Promise<Pick<Response, 'status' | 'json'>>;

export function identityClient(origin: () => string, fetch: Transport) {
  async function request(path: string, method: string, token?: string, code?: string) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const headers: Record<string, string> = { Accept: 'application/json', 'Cache-Control': 'no-store' };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (code !== undefined) headers['Content-Type'] = 'application/json';
      const response = await fetch(origin() + path, {
        method, headers, signal: controller.signal, redirect: 'error', credentials: 'omit',
        body: code === undefined ? undefined : JSON.stringify({code}),
      });
      if (path === '/auth/sign-out') {
        if (response.status !== 204) throw new IdentityError(response.status);
        return null;
      }
      if (response.status !== 200) throw new IdentityError(response.status);
      const body: unknown = await response.json();
      return body;
    } finally {
      clearTimeout(timeout);
    }
  }

  return {
    async exchange(code: string) {
      const data = await request('/auth/access-code', 'POST', undefined, code);
      if (!data || typeof data !== 'object' || !('token' in data) || !validToken(data.token)) {
        throw new Error('Invalid session response');
      }
      return data.token;
    },
    async me(token: string): Promise<Staff> {
      const data = await request('/auth/me', 'GET', token);
      if (!data || typeof data !== 'object' ||
        !('staffId' in data) || typeof data.staffId !== 'string' || !data.staffId.trim() ||
        !('roleId' in data) || !positiveId(data.roleId) ||
        !('locationId' in data) || !positiveId(data.locationId)) {
        throw new Error('Invalid staff assignment');
      }
      return {staffId: data.staffId, roleId: data.roleId, locationId: data.locationId};
    },
    async revoke(token: string) {
      await request('/auth/sign-out', 'POST', token);
    },
  };
}

export type Identity = ReturnType<typeof identityClient>;
