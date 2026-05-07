const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';
const AUTH_BILLING_BASE = import.meta.env.VITE_AUTH_BILLING_URL ?? 'http://localhost:8001';

let _authToken = null;

export function setAuthToken(token) {
  _authToken = token;
}

function authHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (_authToken) headers['Authorization'] = `Bearer ${_authToken}`;
  return headers;
}

async function req(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: authHeaders(),
    body: body != null ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    const err = new Error(`${method} ${path} → ${res.status}: ${text}`);
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  // Workspaces
  getWorkspaces: () => req('GET', '/workspaces'),
  createWorkspace: (name) => req('POST', '/workspaces', { name }),
  renameWorkspace: (id, name) => req('PATCH', `/workspaces/${id}`, { name }),
  deleteWorkspace: (id) => req('DELETE', `/workspaces/${id}`),

  // Notes
  getNotes: (wsId) => req('GET', `/workspaces/${wsId}/notes`),
  createNote: (wsId, name) => req('POST', `/workspaces/${wsId}/notes`, { name }),
  renameNote: (wsId, id, name) => req('PATCH', `/workspaces/${wsId}/notes/${id}`, { name }),
  deleteNote: (wsId, id) => req('DELETE', `/workspaces/${wsId}/notes/${id}`),

  // Validation
  getValidationSpec: () => req('GET', '/validation/spec'),
  validateEntries: (entries) => req('POST', '/validation/validate', { entries }),

  // Settings
  getSettings: () => req('GET', '/settings'),
  updateSettings: (panel_title) => req('PATCH', '/settings', { panel_title }),

  // Sharing
  setNoteSharing: (wsId, noteId, isPublic) =>
    req('PATCH', `/workspaces/${wsId}/notes/${noteId}/share`, { is_public: isPublic }),

  // Account
  deleteAccount: () => req('DELETE', '/account'),
  exportData: async () => {
    const res = await fetch(`${BASE}/export`, { headers: authHeaders() });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`GET /export → ${res.status}: ${text}`);
    }
    return res.blob();
  },

  // Entries
  getEntries: (wsId, noteId) =>
    req('GET', `/workspaces/${wsId}/notes/${noteId}/entries`),
  syncEntries: (wsId, noteId, clientRev, entries) =>
    req('POST', `/workspaces/${wsId}/notes/${noteId}/entries/sync`, {
      client_rev: clientRev,
      entries,
      client_date: new Date().toLocaleDateString('en-CA'),
    }),

  // AI key management
  listAiKeys: () => req('GET', '/ai/keys'),
  storeAiKey: (provider, api_key) => req('POST', '/ai/keys', { provider, api_key }),
  deleteAiKey: (provider) => req('DELETE', `/ai/keys/${provider}`),
  getMessages: () => req('GET', '/ai/messages'),
  clearMessages: () => req('POST', '/ai/messages/clear'),

  // Legal agreements
  getAgreementStatus: () => req('GET', '/agreements/status'),
  acceptAgreements: () => req('POST', '/agreements/accept'),

  // Onboarding / tutorial
  onboardingSetup: () => req('POST', '/onboarding/setup', {
    client_date: new Date().toLocaleDateString('en-CA'),
  }),
  completeTutorial: () => req('POST', '/settings/tutorial-complete'),
};

export async function streamChat(message, provider, keySource, onChunk, onDone, onError) {
  const endpoint = keySource === 'app' ? '/ai/chat/app' : '/ai/chat';
  const res = await fetch(`${BASE}${endpoint}`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ message, provider, client_date: new Date().toLocaleDateString('en-CA') }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`chat → ${res.status}: ${text}`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop(); // hold incomplete line for next chunk
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const data = line.slice(6);
      if (data === '[DONE]') { onDone(); return; }
      try { onChunk(JSON.parse(data)); } catch {}
    }
  }
  onDone();
}

export function getPublicNote(shareToken) {
  return fetch(`${BASE}/public/${shareToken}`).then((res) => {
    if (!res.ok) throw new Error(`public → ${res.status}`);
    return res.json();
  });
}

export const authBillingApi = {
  getEntitlements: (appKey) =>
    fetch(`${AUTH_BILLING_BASE}/entitlements/${appKey}`, {
      headers: authHeaders(),
    }).then((res) => {
      if (!res.ok) throw new Error(`entitlements → ${res.status}`);
      return res.json();
    }),
};
