import { auth } from './firebase';

/** Secure fetch wrapper attaching CSRF custom header and optional Firebase ID token. */
export async function apiFetch(
  url: string,
  options: RequestInit & { mfaToken?: string | null; requireAuth?: boolean } = {}
): Promise<Response> {
  const { mfaToken, requireAuth, headers, ...rest } = options;
  const finalHeaders = new Headers(headers || {});
  finalHeaders.set('X-Requested-With', 'BOTCAP-Web');
  if (rest.body && !finalHeaders.has('Content-Type')) {
    finalHeaders.set('Content-Type', 'application/json');
  }
  if (auth.currentUser) {
    try {
      const token = await auth.currentUser.getIdToken(false);
      finalHeaders.set('Authorization', `Bearer ${token}`);
    } catch {
      if (requireAuth) throw new Error('Authentication session expired. Please sign in again.');
    }
  } else if (requireAuth) {
    throw new Error('Please sign in to continue.');
  }
  if (mfaToken) {
    finalHeaders.set('X-Admin-MFA-Token', mfaToken);
  }
  return fetch(url, {
    ...rest,
    headers: finalHeaders,
    credentials: 'same-origin',
  });
}
