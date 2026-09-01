import { encodeBase64 } from './github.js';

export async function commitPost(client, { postsDir, slug, markdown, images, message }) {
  const headSha = await client.headSha();
  const head = await client.commitInfo(headSha);

  const tree = [
    {
      path: `${postsDir}/${slug}.md`,
      mode: '100644',
      type: 'blob',
      content: markdown
    }
  ];

  for (const image of images) {
    const blob = await client.blob(encodeBase64(image.bytes), 'base64');
    tree.push({
      path: `${postsDir}/${slug}/${image.name}`,
      mode: '100644',
      type: 'blob',
      sha: blob.sha
    });
  }

  const newTree = await client.tree(head.tree.sha, tree);
  const commit = await client.commit(message, newTree.sha, headSha);
  await client.updateRef(commit.sha);

  return commit.sha;
}

export function watchBuild(client, sha, onUpdate) {
  let stopped = false;

  const tick = async () => {
    if (stopped) return;

    try {
      const { workflow_runs: runs } = await client.runs(sha);
      const run = runs && runs[0];

      if (!run) {
        onUpdate({ state: 'pending', text: '等待 Actions 启动…' });
      } else if (run.status !== 'completed') {
        onUpdate({ state: 'running', text: '构建中…', url: run.html_url });
      } else {
        stopped = true;
        onUpdate({
          state: run.conclusion === 'success' ? 'success' : 'failed',
          text: run.conclusion === 'success' ? '构建完成，已发布' : `构建失败：${run.conclusion}`,
          url: run.html_url
        });
        return;
      }
    } catch (err) {
      onUpdate({ state: 'error', text: `查询构建状态失败：${err.message}` });
    }

    setTimeout(tick, 6000);
  };

  tick();
  return () => {
    stopped = true;
  };
}
