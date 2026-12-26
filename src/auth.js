const AUTH_KEY = 'marksmart.auth';

export function isAuthenticated() {
  return sessionStorage.getItem(AUTH_KEY) !== null;
}

// No backend yet: any non-empty email and password are accepted.
export async function login(email, password) {
  if (!email || !password) {
    throw new Error('Email and password are required');
  }
  sessionStorage.setItem(AUTH_KEY, JSON.stringify({ email }));
}

export function getCurrentUser() {
  const raw = sessionStorage.getItem(AUTH_KEY);
  if (!raw) return null;
  const { email } = JSON.parse(raw);
  // No identity service yet: every prototype session is Sarah Miller, so the UI and audit trail
  // never show placeholder names. Admin accounts hold the governance privileges.
  const isAdmin = /admin/i.test(email);
  const name = 'Sarah Miller';
  return {
    email,
    name,
    role: isAdmin ? 'Administrator' : 'Merchandise Planner',
    permissions: isAdmin ? ['EXECUTE_APPROVAL_BLOCK'] : [],
  };
}

export function logout() {
  sessionStorage.removeItem(AUTH_KEY);
}
