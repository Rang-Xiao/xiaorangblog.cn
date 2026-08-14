import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';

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

function articleMarkdown() {
  const body = document.querySelector('.markdown-body');
  if (!body) return '';

  const clone = body.cloneNode(true);
  clone.querySelectorAll('.md-tools, .md-post-title, .anchorjs-link, script, style').forEach((n) => n.remove());

  const title = (document.querySelector('#seo-header') || {}).textContent || document.title;
  return `# ${title.trim()}\n\n${htmlToMarkdown(clone.innerHTML)}\n`;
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

function downloadMarkdown(header) {
  const md = articleMarkdown();
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slugify(header.textContent || document.title)}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  downloadBtn.addEventListener('click', () => downloadMarkdown(header));

  bar.appendChild(copyBtn);
  bar.appendChild(downloadBtn);

  const title = document.createElement('h1');
  title.className = 'md-post-title toc-ignore';
  title.textContent = (header.textContent || document.title).trim();

  body.prepend(bar);
  body.prepend(title);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountToolbar);
} else {
  mountToolbar();
}
