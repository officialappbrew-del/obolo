const configuredApiBase = import.meta.env.VITE_API_BASE_URL || '';
const apiBase = configuredApiBase.replace(/\/+$/, '');

function responseMessage(data, fallback) {
  if (typeof data?.detail === 'string') return data.detail;
  if (Array.isArray(data?.detail)) {
    return data.detail.map((item) => item.msg).filter(Boolean).join(' ');
  }
  return fallback;
}

export async function apiRequest(path, { token, ...options } = {}) {
  const headers = new Headers(options.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${apiBase}${path}`, { ...options, headers });
  let data = {};
  try {
    data = await response.json();
  } catch {
    if (!response.ok) throw new Error('The server returned an unreadable response.');
  }

  if (!response.ok) {
    throw new Error(responseMessage(data, 'The request could not be completed.'));
  }
  return data;
}
