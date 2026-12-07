export async function requestApi(endpoint, options = {}) {
  const headers = new Headers(options.headers);
  if (typeof options.body === 'string') headers.set('Content-Type', 'application/json');
  const response = await fetch('/api' + endpoint, { ...options, headers, cache: 'no-store' });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.error || (response.status === 413 ? 'Choose a spreadsheet up to 4 MB.' : 'The request failed.'));
    error.status = response.status;
    throw error;
  }
  return data;
}
