const REDIS_KEY = 'shield_devices_v1';

const DEFAULT_DEVICES = [
  {
    id: 'node-01',
    node: 'node-01',
    name: 'SHIELD Unit 01',
    location: 'POSKO UTAMA',
    deviceHost: 'shield-01.local'
  }
];

function getUpstashConfig() {
  const url =
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    '';
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    '';

  return {
    url: url.replace(/\/+$/, ''),
    token
  };
}

async function runRedisCommand(command) {
  const { url, token } = getUpstashConfig();
  if (!url || !token) {
    throw new Error('Missing UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN environment variables');
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(command)
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Upstash error (${response.status}): ${text}`);
  }

  return response.json();
}

function sanitizeDevices(list) {
  if (!Array.isArray(list)) return null;

  return list
    .filter(item => item && typeof item === 'object')
    .map((item, idx) => ({
      id: String(item.id || item.node || `node-${idx + 1}`).trim(),
      node: String(item.node || `node-0${idx + 1}`).trim(),
      name: String(item.name || `SHIELD Unit 0${idx + 1}`).trim(),
      location: String(item.location || 'POSKO UTAMA').trim().toUpperCase(),
      deviceHost: String(item.deviceHost || '').trim()
    }));
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

  try {
    if (req.method === 'GET') {
      const data = await runRedisCommand(['GET', REDIS_KEY]);
      if (!data || data.result === null || data.result === undefined) {
        return res.status(200).json({ devices: DEFAULT_DEVICES, source: 'default' });
      }

      const parsed = typeof data.result === 'string' ? JSON.parse(data.result) : data.result;
      const devices = sanitizeDevices(parsed) || DEFAULT_DEVICES;
      return res.status(200).json({ devices, source: 'redis' });
    }

    if (req.method === 'PUT' || req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      const incomingList = Array.isArray(body) ? body : body?.devices;
      const sanitized = sanitizeDevices(incomingList);

      if (!sanitized) {
        return res.status(400).json({ error: 'Payload harus berupa array devices' });
      }

      await runRedisCommand(['SET', REDIS_KEY, JSON.stringify(sanitized)]);
      return res.status(200).json({ ok: true, devices: sanitized });
    }

    res.setHeader('Allow', 'GET, POST, PUT');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('API /api/devices error:', error);
    return res.status(500).json({
      error: error.message || 'Internal server error'
    });
  }
}
