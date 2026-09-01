/**
 * GitHub OAuth token exchange worker for the /admin editor.
 *
 * Deploy on Cloudflare Workers (free plan is enough):
 *   1. Create a GitHub OAuth App
 *      - Homepage URL:            https://xiaorangblog.cn
 *      - Authorization callback:  https://<worker-subdomain>.workers.dev/callback
 *   2. Create a worker, paste this file as its code.
 *   3. Set variables / secrets on the worker:
 *      - GITHUB_CLIENT_ID      (plain variable)
 *      - GITHUB_CLIENT_SECRET  (secret)
 *      - ALLOWED_ORIGIN        e.g. https://xiaorangblog.cn
 *   4. Put the worker URL into source/admin/index.html as data-oauth-base.
 */

const SCOPE = 'repo';
const STATE_COOKIE = 'xr_oauth_state';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/auth') return startAuth(url, env);
    if (url.pathname === '/callback') return finishAuth(request, url, env);

    return new Response('Not found', { status: 404 });
  }
};

function startAuth(url, env) {
  const state = crypto.randomUUID();
  const redirect = new URL('https://github.com/login/oauth/authorize');
  redirect.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  redirect.searchParams.set('scope', SCOPE);
  redirect.searchParams.set('state', state);
  redirect.searchParams.set('redirect_uri', `${url.origin}/callback`);

  return new Response(null, {
    status: 302,
    headers: {
      Location: redirect.toString(),
      'Set-Cookie': `${STATE_COOKIE}=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`
    }
  });
}

async function finishAuth(request, url, env) {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const expected = readCookie(request, STATE_COOKIE);

  if (!code) return postBack(env, { error: '缺少授权码' });
  if (!expected || state !== expected) return postBack(env, { error: 'state 校验失败，请重新登录' });

  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'User-Agent': 'xiaorangblog-admin'
    },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
      redirect_uri: `${url.origin}/callback`
    })
  });

  const data = await res.json();
  if (!data.access_token) {
    return postBack(env, { error: data.error_description || '换取 token 失败' });
  }

  return postBack(env, { token: data.access_token });
}

function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  const match = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(header);
  return match ? match[1] : null;
}

function postBack(env, payload) {
  const origin = env.ALLOWED_ORIGIN || '*';
  const body = `<!DOCTYPE html>
<meta charset="utf-8">
<title>GitHub 授权</title>
<body style="font-family:system-ui;padding:2rem">
<p>处理中，请稍候…</p>
<script>
  var message = 'xr-admin-oauth:' + ${JSON.stringify(JSON.stringify(payload))};
  if (window.opener) {
    window.opener.postMessage(message, ${JSON.stringify(origin)});
    window.close();
  } else {
    document.body.innerHTML = '<p>请回到写作页面重新登录。</p>';
  }
</script>
</body>`;

  return new Response(body, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Set-Cookie': `${STATE_COOKIE}=; Path=/; Max-Age=0`
    }
  });
}
