import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import { zipSync } from 'fflate';

function classesOf(node) {
  return (node.getAttribute?.('class') || '').split(/\s+/).filter(Boolean);
}

function textWithBreaks(node) {
  let out = '';
  for (const child of node.childNodes) {
    if (child.nodeType === 3) out += child.nodeValue;
    else if (child.nodeName === 'BR') out += '\n';
    else if (child.nodeType === 1) out += textWithBreaks(child);
  }
  return out;
}

function createTurndown() {
  const td = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*'
  });
  td.use(gfm);

  td.addRule('katexInline', {
    filter: (node) =>
      node.nodeName === 'SPAN' &&
      classesOf(node).includes('katex') &&
      !classesOf(node.parentNode || {}).includes('katex-display'),
    replacement: (_c, node) => {
      const tex = node.querySelector('annotation[encoding="application/x-tex"]');
      return tex ? `$${tex.textContent.trim()}$` : '';
    }
  });

  td.addRule('katexDisplay', {
    filter: (node) => node.nodeName === 'SPAN' && classesOf(node).includes('katex-display'),
    replacement: (_c, node) => {
      const tex = node.querySelector('annotation[encoding="application/x-tex"]');
      return tex ? `\n\n$$\n${tex.textContent.trim()}\n$$\n\n` : '';
    }
  });

  td.addRule('highlightFigure', {
    filter: (node) => node.nodeName === 'FIGURE' && classesOf(node).includes('highlight'),
    replacement: (_c, node) => {
      const lang = classesOf(node).find((c) => !['highlight', 'hljs'].includes(c)) || '';
      const cell = node.querySelector('td.code') || node;
      const code = textWithBreaks(cell).replace(/\n+$/, '');
      return `\n\n\`\`\`${lang}\n${code}\n\`\`\`\n\n`;
    }
  });

  td.addRule('dropNoise', {
    filter: (node) =>
      node.nodeName === 'STYLE' ||
      node.nodeName === 'SCRIPT' ||
      classesOf(node).includes('copy-btn') ||
      classesOf(node).includes('anchorjs-link') ||
      classesOf(node).includes('md-tools') ||
      classesOf(node).includes('md-post-title'),
    replacement: () => ''
  });

  return td;
}

const turndown = createTurndown();

function htmlToMarkdown(html) {
  return turndown.turndown(html).replace(/\n{3,}/g, '\n\n').trim();
}

function selectionHtml() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;

  const container = document.createElement('div');
  for (let i = 0; i < sel.rangeCount; i++) {
    container.appendChild(sel.getRangeAt(i).cloneContents());
  }
  return container.innerHTML;
}

function insideArticle() {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  const body = document.querySelector('.markdown-body');
  if (!body) return false;
  const node = sel.getRangeAt(0).commonAncestorContainer;
  return body.contains(node.nodeType === 1 ? node : node.parentNode);
}

document.addEventListener('copy', (e) => {
  if (e.altKey || !insideArticle()) return;

  const html = selectionHtml();
  if (!html) return;

  const md = htmlToMarkdown(html);
  if (!md) return;

  e.clipboardData.setData('text/plain', md);
  e.preventDefault();
});

function articleMarkdown(imageMap) {
  const body = document.querySelector('.markdown-body');
  if (!body) return '';

  const clone = body.cloneNode(true);
  clone.querySelectorAll('.md-tools, .md-post-title, .anchorjs-link, script, style').forEach((n) => n.remove());

  if (imageMap) {
    clone.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('data-src') || img.getAttribute('src') || '';
      const name = imageMap.get(new URL(src, location.href).href);
      if (name) img.setAttribute('src', `Images/${name}`);
    });
  }

  const title = (document.querySelector('#seo-header') || {}).textContent || document.title;
  return `# ${title.trim()}\n\n${htmlToMarkdown(clone.innerHTML)}\n`;
}

function articleImageUrls() {
  const body = document.querySelector('.markdown-body');
  if (!body) return [];

  const urls = [];
  body.querySelectorAll('img').forEach((img) => {
    const raw = img.getAttribute('data-src') || img.getAttribute('src') || '';
    if (!raw || raw.startsWith('data:')) return;

    const abs = new URL(raw, location.href).href;
    if (!urls.includes(abs)) urls.push(abs);
  });
  return urls;
}

function fileNameFromUrl(url, taken) {
  let name = decodeURIComponent(url.split('?')[0].split('#')[0].split('/').pop() || 'image');
  name = name.replace(/[\\/:*?"<>|]/g, '') || 'image';
  if (!/\.[a-z0-9]+$/i.test(name)) name += '.png';

  if (!taken.has(name)) return name;

  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let i = 1;
  while (taken.has(`${stem}-${i}${ext}`)) i++;
  return `${stem}-${i}${ext}`;
}

async function fetchImages(urls, onProgress) {
  const taken = new Set();
  const map = new Map();
  const files = {};
  let completed = 0;

  onProgress?.(completed, urls.length);

  await Promise.all(
    urls.map(async (url) => {
      try {
        const res = await fetch(url, { credentials: 'same-origin' });
        if (!res.ok) return;

        const buf = new Uint8Array(await res.arrayBuffer());
        const name = fileNameFromUrl(url, taken);
        taken.add(name);
        map.set(url, name);
        files[name] = buf;
      } catch (err) {
        /* skip unreachable image */
      } finally {
        completed += 1;
        onProgress?.(completed, urls.length);
      }
    })
  );

  return { map, files };
}

function slugify(text) {
  return text.trim().replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '-') || 'post';
}

function flash(btn, text) {
  if (btn.dataset.busy) return;
  const original = btn.textContent;
  btn.dataset.busy = '1';
  btn.classList.add('is-done');
  btn.textContent = text;
  setTimeout(() => {
    btn.textContent = original;
    btn.classList.remove('is-done');
    delete btn.dataset.busy;
  }, 1800);
}

async function writeClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
}

function makeButton(label) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'md-tools-btn';
  btn.textContent = label;
  return btn;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function waitForNextPaint() {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

async function downloadArticle(header, onProgress) {
  const name = slugify(header.textContent || document.title);
  const urls = articleImageUrls();

  if (!urls.length) {
    onProgress?.({ phase: 'markdown' });
    await waitForNextPaint();
    triggerDownload(new Blob([articleMarkdown()], { type: 'text/markdown;charset=utf-8' }), `${name}.md`);
    return { kind: 'md' };
  }

  const { map, files } = await fetchImages(urls, (completed, total) => {
    onProgress?.({ phase: 'images', completed, total });
  });
  const md = articleMarkdown(map);

  const entries = { [`${name}/${name}.md`]: new TextEncoder().encode(md) };
  for (const [file, data] of Object.entries(files)) {
    entries[`${name}/Images/${file}`] = data;
  }

  onProgress?.({ phase: 'packing' });
  await waitForNextPaint();
  const zipped = zipSync(entries, { level: 6 });
  triggerDownload(new Blob([zipped], { type: 'application/zip' }), `${name}.zip`);
  return { kind: 'zip', downloadedImages: Object.keys(files).length, totalImages: urls.length };
}

function showDownloadProgress(btn, progress) {
  if (progress.phase === 'images') {
    btn.textContent = `下载图片 ${progress.completed}/${progress.total}`;
  } else if (progress.phase === 'packing') {
    btn.textContent = '正在压缩…';
  } else {
    btn.textContent = '正在生成 Markdown…';
  }
}

function mountToolbar() {
  const header = document.querySelector('#seo-header');
  const body = document.querySelector('.markdown-body');
  if (!header || !body) return;

  const bar = document.createElement('div');
  bar.className = 'md-tools';

  const copyBtn = makeButton('复制全文 Markdown');
  copyBtn.addEventListener('click', async () => {
    try {
      await writeClipboard(articleMarkdown());
      flash(copyBtn, '已复制到剪贴板');
    } catch (err) {
      flash(copyBtn, '复制失败');
    }
  });

  const downloadBtn = makeButton('下载 Markdown');
  downloadBtn.addEventListener('click', async () => {
    if (downloadBtn.dataset.busy) return;
    const label = downloadBtn.textContent;
    downloadBtn.dataset.busy = '1';
    downloadBtn.disabled = true;
    downloadBtn.classList.add('is-busy');
    try {
      const result = await downloadArticle(header, (progress) => showDownloadProgress(downloadBtn, progress));
      delete downloadBtn.dataset.busy;
      downloadBtn.disabled = false;
      downloadBtn.classList.remove('is-busy');
      downloadBtn.textContent = label;
      flash(downloadBtn, result.kind === 'zip' ? `已打包下载 (${result.downloadedImages}/${result.totalImages})` : '已下载');
    } catch (err) {
      delete downloadBtn.dataset.busy;
      downloadBtn.disabled = false;
      downloadBtn.classList.remove('is-busy');
      downloadBtn.textContent = label;
      flash(downloadBtn, '下载失败');
    }
  });

  bar.appendChild(copyBtn);
  bar.appendChild(downloadBtn);

  const title = document.createElement('h1');
  title.className = 'md-post-title toc-ignore';
  title.textContent = (header.textContent || document.title).trim();

  body.prepend(title);
  body.prepend(bar);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountToolbar);
} else {
  mountToolbar();
}
