/**
 * GitHub OAuth token exchange service for the /admin editor.
 *
 * Runs on the blog owner's own server behind Caddy:
 *   https://oauth.xiaorangblog.cn  ->  127.0.0.1:8787
 *
 * Environment variables (see deploy/oauth.env):
 *   GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, ALLOWED_ORIGIN, PUBLIC_ORIGIN, PORT
 */

const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');
const dns = require('node:dns').promises;

const PORT = Number(process.env.PORT || 8787);
const CLIENT_ID = process.env.GITHUB_CLIENT_ID;
const CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || 'https://xiaorangblog.cn';
const PUBLIC_ORIGIN = process.env.PUBLIC_ORIGIN || 'https://oauth.xiaorangblog.cn';

const SCOPE = 'repo';
const STATE_COOKIE = 'xr_oauth_state';

// github.com 的出口会被逐 IP 临时阻断（成功一次后该 IP 常被黑洞数分钟），
// 因此维护一份前端 IP 池，登录时并行竞速，取第一个拿到 access_token 的结果。
const TOKEN_HOST = 'github.com';
const TOKEN_PATH = '/login/oauth/access_token';
const TOKEN_TIMEOUT = 5000;
const FALLBACK_IPS = [
  '140.82.112.3', '140.82.112.4', '140.82.113.3', '140.82.113.4',
  '140.82.114.3', '140.82.114.4', '140.82.116.3', '140.82.116.4',
  '140.82.121.3', '140.82.121.4', '192.30.255.112', '192.30.255.113',
  '20.205.243.166', '4.237.22.38', '20.27.177.113', '20.26.156.215',
  '20.201.28.151', '20.207.73.82', '20.233.83.145', '20.248.137.48',
  '20.29.134.23', '20.87.245.0'
];
let lastGoodIp = null;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, PUBLIC_ORIGIN);

  if (url.pathname === '/auth') return startAuth(res);
  if (url.pathname === '/callback') return finishAuth(req, url, res);
  if (url.pathname === '/healthz') return send(res, 200, 'text/plain', 'ok');

  send(res, 404, 'text/plain', 'Not found');
});

function startAuth(res) {
  const state = crypto.randomUUID();
  const redirect = new URL('https://github.com/login/oauth/authorize');
  redirect.searchParams.set('client_id', CLIENT_ID);
  redirect.searchParams.set('scope', SCOPE);
  redirect.searchParams.set('state', state);
  redirect.searchParams.set('redirect_uri', `${PUBLIC_ORIGIN}/callback`);

  res.writeHead(302, {
    Location: redirect.toString(),
    'Set-Cookie': `${STATE_COOKIE}=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`
  });
  res.end();
}

async function finishAuth(req, url, res) {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expected = readCookie(req, STATE_COOKIE);

  if (!code) return postBack(res, { error: '缺少授权码' });
  if (!expected || state !== expected) return postBack(res, { error: 'state 校验失败，请重新登录' });

  try {
    const data = await exchangeToken(code);
    if (!data.access_token) {
      return postBack(res, { error: data.error_description || '换取 token 失败' });
    }

    postBack(res, { token: data.access_token });
  } catch (err) {
    postBack(res, { error: `请求 GitHub 失败：${err.message}` });
  }
}

async function candidateIps() {
  const resolved = await dns.resolve4(TOKEN_HOST).catch(() => []);
  return [...new Set([lastGoodIp, ...FALLBACK_IPS, ...resolved].filter(Boolean))];
}

async function exchangeToken(code) {
  const payload = JSON.stringify({
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    code,
    redirect_uri: `${PUBLIC_ORIGIN}/callback`
  });

  const ips = await candidateIps();
  const results = await Promise.all(
    ips.map(async (ip) => {
      try {
        const data = JSON.parse(await postToken(ip, payload));
        console.log(`token exchange responded via ${ip}: ${data.access_token ? 'ok' : data.error}`);
        return { ip, data };
      } catch (err) {
        console.warn(`token exchange failed via ${ip}: ${err.message}`);
        return null;
      }
    })
  );

  const answered = results.filter(Boolean);
  if (!answered.length) throw new Error('所有 github.com 出口均不可达');

  const winner = answered.find((item) => item.data.access_token) || answered[0];
  lastGoodIp = winner.ip;
  return winner.data;
}

function postToken(ip, payload) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        host: ip,
        servername: TOKEN_HOST,
        port: 443,
        path: TOKEN_PATH,
        method: 'POST',
        timeout: TOKEN_TIMEOUT,
        headers: {
          Host: TOKEN_HOST,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          Accept: 'application/json',
          'User-Agent': 'xiaorangblog-admin'
        }
      },
      (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => {
          body += chunk;
        });
        response.on('end', () => resolve(body));
      }
    );

    req.on('timeout', () => req.destroy(new Error(`连接 ${ip} 超时`)));
    req.on('error', reject);
    req.end(payload);
  });
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  const match = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(header);
  return match ? match[1] : null;
}

function postBack(res, payload) {
  const body = `<!DOCTYPE html>
<meta charset="utf-8">
<title>GitHub 授权</title>
<body style="font-family:system-ui;padding:2rem">
<p>处理中，请稍候…</p>
<script>
  var message = 'xr-admin-oauth:' + ${JSON.stringify(JSON.stringify(payload))};
  if (window.opener) {
    window.opener.postMessage(message, ${JSON.stringify(ALLOWED_ORIGIN)});
    window.close();
  } else {
    document.body.innerHTML = '<p>请回到写作页面重新登录。</p>';
  }
</script>
</body>`;

  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Set-Cookie': `${STATE_COOKIE}=; Path=/; Max-Age=0`
  });
  res.end(body);
}

function send(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': type });
  res.end(body);
}

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET 未设置');
  process.exit(1);
}

server.listen(PORT, '127.0.0.1', () => {
  console.log(`oauth service listening on 127.0.0.1:${PORT}`);
});
