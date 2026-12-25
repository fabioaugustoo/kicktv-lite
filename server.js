'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = parseInt(process.env.PORT || '8080', 10);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

const PUBLIC_DIR = path.join(__dirname, 'public');
const HLS_JS_PATH = path.join(__dirname, 'node_modules', 'hls.js', 'dist', 'hls.light.min.js');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const ALLOWED_LANGS = new Set([
  'all', 'pt', 'es', 'en', 'fr', 'de', 'ar', 'tr', 'ru', 'ja', 'ko', 'it', 'pl'
]);

const SLUG_RE = /^[a-zA-Z0-9_-]{1,50}$/;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

const cache = new Map();
const inFlight = new Map();
const rateLimitMap = new Map();

function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value, ttlMs) {
  if (cache.size > 400) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function dedupe(key, fn) {
  if (inFlight.has(key)) {
    return inFlight.get(key);
  }
  const p = Promise.resolve()
    .then(fn)
    .finally(() => {
      inFlight.delete(key);
    });
  inFlight.set(key, p);
  return p;
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function checkRateLimit(req, limitPerMin) {
  const ip = getClientIp(req);
  const now = Date.now();
  const windowMs = 60 * 1000;

  let rec = rateLimitMap.get(ip);
  if (!rec || now > rec.resetAt) {
    if (rateLimitMap.size > 2000) {
      rateLimitMap.clear();
    }
    rec = { count: 1, resetAt: now + windowMs };
    rateLimitMap.set(ip, rec);
    return true;
  }

  rec.count += 1;
  return rec.count <= limitPerMin;
}

function httpsGet(targetUrl, timeoutMs = 8000, redirectsLeft = 3) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      targetUrl,
      {
        headers: {
          'User-Agent': UA,
          'Accept': '*/*',
          'Accept-Encoding': 'identity'
        }
      },
      (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location &&
          redirectsLeft > 0
        ) {
          res.resume();
          const nextUrl = new URL(res.headers.location, targetUrl).toString();
          resolve(httpsGet(nextUrl, timeoutMs, redirectsLeft - 1));
          return;
        }

        const chunks = [];
        let totalBytes = 0;
        const maxBytes = 4 * 1024 * 1024;

        res.on('data', (chunk) => {
          totalBytes += chunk.length;
          if (totalBytes <= maxBytes) {
            chunks.push(chunk);
          }
        });

        res.on('end', () => {
          resolve({
            status: res.statusCode || 500,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Request timed out'));
    });

    req.on('error', reject);
  });
}

function pickThumb(item) {
  if (item && item.channel && item.channel.id) {
    return 'https://web.kick.com/api/v1/channels/' + item.channel.id + '/thumbnail.jpeg?height=480';
  }
  if (item && item.thumbnail) {
    if (typeof item.thumbnail.src === 'string' && item.thumbnail.src) {
      return item.thumbnail.src.replace('height=720', 'height=480').replace('height=1080', 'height=480');
    }
    if (typeof item.thumbnail.url === 'string' && item.thumbnail.url) {
      return item.thumbnail.url;
    }
  }
  return '';
}

function normalizeLivestream(item) {
  const ch = item.channel || {};
  const user = ch.user || {};
  const slug = String(ch.slug || item.slug || '').trim();
  const username = String(ch.username || user.username || slug).trim();
  const category =
    (item.category && item.category.name) ||
    (Array.isArray(item.categories) && item.categories[0] && item.categories[0].name) ||
    '';

  return {
    slug,
    username,
    title: String(item.title || item.session_title || '').trim(),
    viewers: Number(item.viewer_count || 0),
    category: String(category),
    language: String(item.language || ''),
    thumb: pickThumb(item),
    avatar: String(ch.profile_pic || user.profile_pic || '')
  };
}

function fetchLivestreams(lang, limit) {
  const cacheKey = 'livestreams:' + lang + ':' + limit;
  const cached = getCached(cacheKey);
  if (cached) return Promise.resolve(cached);

  return dedupe(cacheKey, async () => {
    const again = getCached(cacheKey);
    if (again) return again;

    const qs = new URLSearchParams({
      limit: String(limit),
      sort: 'viewer_count_desc'
    });
    if (lang !== 'all') {
      qs.set('language', lang);
    }

    let items = [];
    const primaryUrl = 'https://web.kick.com/api/v1/livestreams?' + qs.toString();
    const res = await httpsGet(primaryUrl);

    if (res.status === 200) {
      const parsed = JSON.parse(res.body);
      const raw = (parsed && parsed.data && parsed.data.livestreams) || [];
      items = raw.map(normalizeLivestream).filter((x) => x.slug);
    } else {
      const fallbackLang = lang === 'all' ? 'en' : lang;
      const fallbackUrl =
        'https://kick.com/stream/livestreams/' +
        encodeURIComponent(fallbackLang) +
        '?limit=' +
        limit +
        '&sort=desc' +
        (lang !== 'all' ? '&strict=true' : '');
      const fb = await httpsGet(fallbackUrl);
      if (fb.status === 200) {
        const parsed = JSON.parse(fb.body);
        const raw = (parsed && parsed.data) || [];
        items = raw.map(normalizeLivestream).filter((x) => x.slug);
      } else {
        throw new Error('Kick livestreams unavailable (HTTP ' + res.status + ')');
      }
    }

    const result = { lang, updatedAt: Date.now(), streams: items };
    setCached(cacheKey, result, 30 * 1000);
    return result;
  });
}

function fetchChannelRaw(slug) {
  const normalized = slug.toLowerCase();
  const cacheKey = 'channel:' + normalized;
  const cached = getCached(cacheKey);
  if (cached) return Promise.resolve(cached);

  return dedupe(cacheKey, async () => {
    const again = getCached(cacheKey);
    if (again) return again;

    const res = await httpsGet('https://kick.com/api/v2/channels/' + encodeURIComponent(normalized));
    if (res.status === 404) {
      return { notFound: true };
    }
    if (res.status !== 200) {
      throw new Error('Kick channel lookup failed (HTTP ' + res.status + ')');
    }

    const data = JSON.parse(res.body);
    const livestream = data.livestream || null;
    const isLive = Boolean(livestream && livestream.is_live !== false);
    const category =
      livestream && Array.isArray(livestream.categories) && livestream.categories[0]
        ? String(livestream.categories[0].name || '')
        : '';

    const info = {
      notFound: false,
      slug: String(data.slug || normalized),
      username: String((data.user && data.user.username) || data.slug || normalized),
      avatar: String((data.user && data.user.profile_pic) || ''),
      isLive,
      title: livestream ? String(livestream.session_title || '') : '',
      viewers: livestream ? Number(livestream.viewer_count || 0) : 0,
      category,
      playbackUrl: typeof data.playback_url === 'string' && data.playback_url ? data.playback_url : '',
      embedUrl: 'https://player.kick.com/' + encodeURIComponent(String(data.slug || normalized)) + '?autoplay=true'
    };

    setCached(cacheKey, info, 15 * 1000);
    return info;
  });
}

function fetchSearch(query) {
  const clean = query.trim().slice(0, 50);
  if (!clean) return Promise.resolve([]);

  const cacheKey = 'search:' + clean.toLowerCase();
  const cached = getCached(cacheKey);
  if (cached) return Promise.resolve(cached);

  return dedupe(cacheKey, async () => {
    const again = getCached(cacheKey);
    if (again) return again;

    const res = await httpsGet(
      'https://kick.com/api/search?searched_word=' + encodeURIComponent(clean)
    );
    if (res.status !== 200) {
      return [];
    }

    const data = JSON.parse(res.body);
    const raw = Array.isArray(data && data.channels) ? data.channels : [];
    const results = raw
      .slice(0, 8)
      .map((c) => {
        const slug = String(c.slug || '').trim();
        const username = String(c.username || (c.user && c.user.username) || slug).trim();
        const isLive = Boolean(c.isLive || c.is_live || (c.livestream && c.livestream.is_live !== false));
        const viewers = Number(
          c.viewers_count || (c.livestream && c.livestream.viewer_count) || 0
        );
        return {
          slug,
          username,
          isLive,
          viewers,
          avatar: String(c.profile_pic || (c.user && (c.user.profilePic || c.user.profile_pic)) || '')
        };
      })
      .filter((x) => x.slug);

    results.sort((a, b) => {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      return b.viewers - a.viewers;
    });

    setCached(cacheKey, results, 20 * 1000);
    return results;
  });
}

function rewritePlaylistUrls(playlistText, baseUrl) {
  return playlistText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) {
        return line;
      }
      if (/^https?:\/\//i.test(trimmed)) {
        return trimmed;
      }
      try {
        return new URL(trimmed, baseUrl).toString();
      } catch (_) {
        return trimmed;
      }
    })
    .join('\n');
}

function fetchHlsMaster(slug) {
  const normalized = slug.toLowerCase();
  const cacheKey = 'hls:' + normalized;
  const cached = getCached(cacheKey);
  if (cached) return Promise.resolve(cached);

  return dedupe(cacheKey, async () => {
    const again = getCached(cacheKey);
    if (again) return again;

    const info = await fetchChannelRaw(normalized);
    if (info.notFound || !info.isLive || !info.playbackUrl) {
      return { status: 404, body: 'Stream offline' };
    }

    const master = await httpsGet(info.playbackUrl, 8000);
    if (master.status !== 200 || !master.body.includes('#EXTM3U')) {
      return { status: 502, body: 'Could not fetch HLS manifest' };
    }

    const result = {
      status: 200,
      body: rewritePlaylistUrls(master.body, info.playbackUrl)
    };
    setCached(cacheKey, result, 5 * 1000);
    return result;
  });
}

function sendJson(res, statusCode, payload, cacheHeader) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, Object.assign({}, SECURITY_HEADERS, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheHeader || 'no-store'
  }));
  res.end(body);
}

function sendFile(res, filePath, contentType, cacheHeader) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, Object.assign({}, SECURITY_HEADERS, {
        'Content-Type': 'text/plain; charset=utf-8'
      }));
      res.end('Not found');
      return;
    }
    res.writeHead(200, Object.assign({}, SECURITY_HEADERS, {
      'Content-Type': contentType,
      'Cache-Control': cacheHeader || 'public, max-age=300'
    }));
    res.end(data);
  });
}

const STATIC_ROUTES = {
  '/vendor/hls.light.min.js': { file: HLS_JS_PATH, type: 'application/javascript; charset=utf-8', cache: 'public, max-age=86400' },
  '/styles.css': { file: path.join(PUBLIC_DIR, 'styles.css'), type: 'text/css; charset=utf-8', cache: 'public, max-age=300' },
  '/app.js': { file: path.join(PUBLIC_DIR, 'app.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=300' },
  '/favicon.ico': { file: path.join(PUBLIC_DIR, 'favicon.ico'), type: 'image/x-icon', cache: 'public, max-age=86400' },
  '/favicon.svg': { file: path.join(PUBLIC_DIR, 'favicon.svg'), type: 'image/svg+xml', cache: 'public, max-age=86400' },
  '/favicon-32x32.png': { file: path.join(PUBLIC_DIR, 'favicon-32x32.png'), type: 'image/png', cache: 'public, max-age=86400' },
  '/favicon-192x192.png': { file: path.join(PUBLIC_DIR, 'favicon-192x192.png'), type: 'image/png', cache: 'public, max-age=86400' },
  '/apple-touch-icon.png': { file: path.join(PUBLIC_DIR, 'apple-touch-icon.png'), type: 'image/png', cache: 'public, max-age=86400' },
  '/og-image.jpg': { file: path.join(PUBLIC_DIR, 'og-image.jpg'), type: 'image/jpeg', cache: 'public, max-age=86400' }
};

const server = http.createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const pathname = parsedUrl.pathname;

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'Method not allowed' });
      return;
    }

    if (pathname === '/api/health') {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname.startsWith('/api/')) {
      if (!checkRateLimit(req, 80)) {
        sendJson(res, 429, { error: 'Muitas requisições seguidas. Aguarde alguns segundos.' });
        return;
      }
    }

    if (pathname === '/api/livestreams') {
      const rawLang = (parsedUrl.searchParams.get('lang') || 'pt').toLowerCase();
      const lang = ALLOWED_LANGS.has(rawLang) ? rawLang : 'pt';
      const rawLimit = parseInt(parsedUrl.searchParams.get('limit') || '24', 10);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 36) : 24;

      const data = await fetchLivestreams(lang, limit);
      sendJson(res, 200, data, 'public, max-age=15');
      return;
    }

    if (pathname === '/api/search') {
      const q = parsedUrl.searchParams.get('q') || '';
      const channels = await fetchSearch(q);
      sendJson(res, 200, { channels }, 'public, max-age=15');
      return;
    }

    const channelMatch = pathname.match(/^\/api\/channel\/([a-zA-Z0-9_-]{1,50})$/);
    if (channelMatch) {
      const slug = channelMatch[1];
      const info = await fetchChannelRaw(slug);
      if (info.notFound) {
        sendJson(res, 404, { error: 'Canal não encontrado', notFound: true });
        return;
      }
      sendJson(
        res,
        200,
        {
          slug: info.slug,
          username: info.username,
          avatar: info.avatar,
          isLive: info.isLive,
          title: info.title,
          viewers: info.viewers,
          category: info.category,
          hasHls: Boolean(info.isLive && info.playbackUrl),
          embedUrl: info.embedUrl
        },
        'no-store'
      );
      return;
    }

    const hlsMatch = pathname.match(/^\/api\/hls\/([a-zA-Z0-9_-]{1,50})\.m3u8$/);
    if (hlsMatch) {
      const slug = hlsMatch[1];
      const master = await fetchHlsMaster(slug);
      if (master.status !== 200) {
        res.writeHead(master.status, Object.assign({}, SECURITY_HEADERS, {
          'Content-Type': 'text/plain; charset=utf-8'
        }));
        res.end(master.body);
        return;
      }

      res.writeHead(200, Object.assign({}, SECURITY_HEADERS, {
        'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*'
      }));
      res.end(master.body);
      return;
    }

    const staticAsset = STATIC_ROUTES[pathname];
    if (staticAsset) {
      sendFile(res, staticAsset.file, staticAsset.type, staticAsset.cache);
      return;
    }

    // Home page or direct streamer route: / or /<username>
    const cleanPath = pathname.replace(/\/+$/, '') || '/';
    if (cleanPath === '/' || SLUG_RE.test(cleanPath.slice(1))) {
      sendFile(res, path.join(PUBLIC_DIR, 'index.html'), 'text/html; charset=utf-8', 'no-cache');
      return;
    }

    res.writeHead(404, Object.assign({}, SECURITY_HEADERS, {
      'Content-Type': 'text/plain; charset=utf-8'
    }));
    res.end('Not found');
  } catch (err) {
    console.error('[server error]', err && err.message ? err.message : err);
    if (!res.headersSent) {
      sendJson(res, 502, { error: 'Erro temporário ao consultar a Kick. Tente novamente.' });
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log('Kick TV Player listening on http://localhost:' + PORT);
});
