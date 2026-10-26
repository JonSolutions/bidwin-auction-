// In development, requests are forwarded to the backend via the "proxy"
// entry in package.json, so relative paths reach it correctly regardless
// of whether the page itself is being viewed through a host/port the
// browser can otherwise reach directly (e.g. a preview environment that
// only exposes the frontend's own origin). REACT_APP_API_BASE remains
// available as an explicit override for anyone who does need to point at
// a different backend origin.
const API_BASE = process.env.REACT_APP_API_BASE || '';

async function request(path, options) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });

  const contentType = res.headers.get('content-type') || '';
  let data = null;
  if (contentType.includes('application/json')) {
    data = await res.json().catch(() => null);
  }

  if (!res.ok || data === null) {
    const message = (data && data.error) || `Request to ${path} failed with ${res.status}`;
    throw new Error(message);
  }
  return data;
}

export function getJobs() {
  return request('/api/jobs');
}

export function createJob(title, startingPrice) {
  return request('/api/jobs', { method: 'POST', body: JSON.stringify({ title, startingPrice }) });
}

export function closeJob(id) {
  return request(`/api/jobs/${id}/close`, { method: 'PUT' });
}

export function placeBid(jobId, contractor, amount) {
  return request(`/api/jobs/${jobId}/bids`, { method: 'POST', body: JSON.stringify({ contractor, amount }) });
}

export function withdrawBid(jobId, bidId) {
  return request(`/api/jobs/${jobId}/bids/${bidId}`, { method: 'DELETE' });
}
