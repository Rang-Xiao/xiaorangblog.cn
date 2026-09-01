const STORAGE_KEY = 'xr-admin-token';
const MESSAGE_PREFIX = 'xr-admin-oauth:';

export function getToken() {
  return localStorage.getItem(STORAGE_KEY);
}

export function setToken(token) {
  localStorage.setItem(STORAGE_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(STORAGE_KEY);
}

export function login(oauthBase) {
  const base = oauthBase || location.origin;

  return new Promise((resolve, reject) => {
    const popup = window.open(`${base}/auth`, 'github-oauth', 'width=720,height=760');
    if (!popup) {
      reject(new Error('弹窗被拦截，请允许本站弹出窗口'));
      return;
    }

    const timer = setInterval(() => {
      if (popup.closed) {
        cleanup();
        reject(new Error('授权窗口已关闭'));
      }
    }, 500);

    function cleanup() {
      clearInterval(timer);
      window.removeEventListener('message', onMessage);
    }

    function onMessage(event) {
      if (typeof event.data !== 'string' || !event.data.startsWith(MESSAGE_PREFIX)) return;
      if (new URL(base).origin !== event.origin) return;

      cleanup();

      const payload = JSON.parse(event.data.slice(MESSAGE_PREFIX.length));
      if (payload.token) {
        setToken(payload.token);
        resolve(payload.token);
      } else {
        reject(new Error(payload.error || '授权失败'));
      }
    }

    window.addEventListener('message', onMessage);
  });
}

export async function verify(client) {
  const user = await client.me();

  let permission = null;
  try {
    ({ permission } = await client.permission(user.login));
  } catch (err) {
    throw new Error(`账号 ${user.login} 不是本仓库的协作者（${err.message.slice(0, 60)}）`);
  }

  if (!['admin', 'write', 'maintain'].includes(permission)) {
    throw new Error(`账号 ${user.login} 没有本仓库的写入权限`);
  }

  return user;
}
