import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { validToken } from './identity';
import type { CredentialStore } from './session';
import { parseStoredDetails } from './staff-details';

const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const key = 'sankirtanx.identity.v1';

// iOS Keychain entries can survive uninstall. A new sandbox must start signed out.
// Cache eviction also requires a new sign-in. This marker contains no credentials.
async function checkInstall() {
  const marker = new File(Paths.cache, 'staff-install-v1');
  if (!marker.exists) {
    await SecureStore.deleteItemAsync(key, options);
    marker.create();
  }
}

export const credentials: CredentialStore = {
  async read() {
    await checkInstall();
    const encoded = await SecureStore.getItemAsync(key, options);
    if (encoded === null) return null;
    const data: unknown = JSON.parse(encoded);
    if (!data || typeof data !== 'object' || !('purpose' in data) || !('token' in data) ||
      (data.purpose !== 'session' && data.purpose !== 'revocation') || !validToken(data.token)) {
      throw new Error('Secure session data is unreadable');
    }
    if (data.purpose === 'session' && 'profile' in data && data.profile && typeof data.profile === 'object'
      && 'staffId' in data.profile && typeof data.profile.staffId === 'string' && 'details' in data.profile) {
      const details = parseStoredDetails(data.profile.details);
      if (details) return {purpose: 'session', token: data.token, profile: {staffId: data.profile.staffId, details}};
    }
    return {purpose: data.purpose, token: data.token};
  },
  async write(value) {
    await checkInstall();
    await SecureStore.setItemAsync(key, JSON.stringify(value), options);
  },
  async clear() {
    await SecureStore.deleteItemAsync(key, options);
  },
};
