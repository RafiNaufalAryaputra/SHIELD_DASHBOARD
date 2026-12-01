module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const baseUrl = String(body.baseUrl || '').trim().replace(/\/+$/, '');
    const mode = String(body.mode || '').trim().toLowerCase();

    if (!/^https:\/\/[a-z0-9.-]+/i.test(baseUrl)) {
      return res.status(400).json({ error: 'baseUrl harus berupa URL HTTPS tunnel yang valid' });
    }

    if (!['auto', 'on', 'off'].includes(mode)) {
      return res.status(400).json({ error: 'mode harus auto, on, atau off' });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    let espResponse = await fetch(`${baseUrl}/api/fan`, {
      method: 'POST',
      headers: {
        'X-SHIELD-Control': '1',
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({ mode }).toString(),
      signal: controller.signal
    });

    if (espResponse.status === 404 || espResponse.status === 405) {
      espResponse = await fetch(`${baseUrl}/api/fan?mode=${encodeURIComponent(mode)}`, {
        method: 'GET',
        signal: controller.signal
      });
    }

    clearTimeout(timeoutId);

    const text = await espResponse.text();
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { raw: text };
    }

    if (!espResponse.ok) {
      return res.status(espResponse.status).json({
        error: `ESP32 merespons HTTP ${espResponse.status}`,
        detail: parsed
      });
    }

    return res.status(200).json(parsed);
  } catch (error) {
    console.error('API /api/fan proxy error:', error);
    return res.status(502).json({
      error: error.message || 'Gagal menghubungi ESP32 melalui tunnel'
    });
  }
};
