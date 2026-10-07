// Channels that carry files (photos / videos up to 50 MB) need longer than the usual 8 s
const SLOW_CHANNELS = { 'save-product-media': 180000, 'save-product': 60000, 'update-item': 60000 };

async function proxyToServer(channel, args, store) {
  const addr = store.get('serverAddress', '');
  const token = store.get('networkToken', '');
  if (!addr) throw new Error('No server address configured. Set it in Network Settings.');

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), SLOW_CHANNELS[channel] || 8000);

  try {
    const response = await fetch(`${addr}/api/ipc/${channel}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-network-token': token },
      body: JSON.stringify({ args: args || [] }),
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (!response.ok) throw new Error(`Server returned HTTP ${response.status}`);
    const data = await response.json();
    if (data.success === false) throw new Error(data.error || 'Server error');
    return data.result;
  } catch (err) {
    clearTimeout(timeoutId);
    throw err.name === 'AbortError' ? new Error('Could not reach server — check that the server PC is running and the address is correct') : err;
  }
}

module.exports = { proxyToServer };
