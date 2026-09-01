const API = 'https://api.github.com';

export function createClient(token, owner, repo, branch) {
  async function call(path, options = {}) {
    const res = await fetch(path.startsWith('http') ? path : API + path, {
      ...options,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers
      }
    });

    if (!res.ok) {
      const detail = await res.text();
      const error = new Error(`${res.status} ${res.statusText} ${detail.slice(0, 200)}`);
      error.status = res.status;
      throw error;
    }

    return res.status === 204 ? null : res.json();
  }

  const base = `/repos/${owner}/${repo}`;

  return {
    call,
    owner,
    repo,
    branch,

    me: () => call('/user'),

    permission: (login) => call(`${base}/collaborators/${login}/permission`),

    list: (dir) => call(`${base}/contents/${encodeURI(dir)}?ref=${branch}`),

    read: async (path) => {
      const file = await call(`${base}/contents/${encodeURI(path)}?ref=${branch}`);
      return decodeBase64(file.content);
    },

    headSha: async () => {
      const ref = await call(`${base}/git/ref/heads/${branch}`);
      return ref.object.sha;
    },

    commitInfo: (sha) => call(`${base}/git/commits/${sha}`),

    blob: (content, encoding) =>
      call(`${base}/git/blobs`, {
        method: 'POST',
        body: JSON.stringify({ content, encoding })
      }),

    tree: (baseTree, tree) =>
      call(`${base}/git/trees`, {
        method: 'POST',
        body: JSON.stringify({ base_tree: baseTree, tree })
      }),

    commit: (message, treeSha, parent) =>
      call(`${base}/git/commits`, {
        method: 'POST',
        body: JSON.stringify({ message, tree: treeSha, parents: [parent] })
      }),

    updateRef: (sha) =>
      call(`${base}/git/refs/heads/${branch}`, {
        method: 'PATCH',
        body: JSON.stringify({ sha })
      }),

    runs: (sha) => call(`${base}/actions/runs?branch=${branch}&head_sha=${sha}`)
  };
}

export function decodeBase64(value) {
  const binary = atob(value.replace(/\s/g, ''));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder('utf-8').decode(bytes);
}

export function encodeBase64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function textToBase64(text) {
  return encodeBase64(new TextEncoder().encode(text));
}
