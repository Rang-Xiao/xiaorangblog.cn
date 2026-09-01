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
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT || 8787);
const CLIENT_ID = process.env.GITHUB_CLIENT_ID;
const CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || 'https://xiaorangblog.cn';
const PUBLIC_ORIGIN = process.env.PUBLIC_ORIGIN || 'https://oauth.xiaorangblog.cn';

const SCOPE = 'repo';
const STATE_COOKIE = 'xr_oauth_state';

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
    const response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'xiaorangblog-admin'
      },
      body: JSON.stringify({
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        code,
        redirect_uri: `${PUBLIC_ORIGIN}/callback`
      })
    });

    const data = await response.json();
    if (!data.access_token) {
      return postBack(res, { error: data.error_description || '换取 token 失败' });
    }

    postBack(res, { token: data.access_token });
  } catch (err) {
    postBack(res, { error: `请求 GitHub 失败：${err.message}` });
  }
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
