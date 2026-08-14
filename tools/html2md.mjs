import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';

const SRC_ROOT = 'd:/GithubRepos/blog';
const OUT_POSTS = resolve('source/_posts');

const targets = process.argv.slice(2);
if (!targets.length) {
  console.error('usage: node tools/html2md.mjs <relative/dir> ...');
  process.exit(1);
}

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

function buildTurndown() {
  const td = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*'
  });
  td.use(gfm);

  td.addRule('katex', {
    filter: (node) =>
      node.nodeName === 'SPAN' &&
      classesOf(node).includes('katex') &&
      !classesOf(node.parentNode).includes('katex-display'),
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
      const codeCell = node.querySelector('td.code') || node;
      const code = textWithBreaks(codeCell).replace(/\n+$/, '');
      return `\n\n\`\`\`${lang}\n${code}\n\`\`\`\n\n`;
    }
  });

  td.addRule('stripCopyBtn', {
    filter: (node) => classesOf(node).includes('copy-btn') || node.nodeName === 'STYLE',
    replacement: () => ''
  });

  return td;
}

function extract(html) {
  const dom = new JSDOM(html);
  const doc = dom.window.document;

  const title =
    doc.querySelector('meta[property="og:title"]')?.content?.trim() ||
    doc.querySelector('title')?.textContent?.trim() ||
    'untitled';

  const date =
    doc.querySelector('meta[property="article:published_time"]')?.content ||
    doc.querySelector('time')?.getAttribute('datetime') ||
    '';

  const noise = new Set(['Categories', 'Tags', 'categories', 'tags', '分类', '标签']);

  const tags = [...doc.querySelectorAll('a[href*="/tags/"]')]
    .map((a) => a.textContent.trim().replace(/^#/, ''))
    .filter((t) => t && t.length < 40 && !noise.has(t));

  const categories = [...doc.querySelectorAll('a[href*="/categories/"]')]
    .map((a) => a.textContent.trim())
    .filter((t) => t && t.length < 40 && !noise.has(t));

  const body =
    doc.querySelector('.markdown-body') ||
    doc.querySelector('#article-container') ||
    doc.querySelector('.post-content');

  if (!body) throw new Error('body container not found');

  body.querySelectorAll('script, style, .copy-btn, .anchorjs-link').forEach((n) => n.remove());

  return { title, date, tags: [...new Set(tags)], categories: [...new Set(categories)], body };
}

function yamlList(items) {
  return items.length ? '\n' + items.map((t) => `  - ${t}`).join('\n') : ' []';
}

const td = buildTurndown();

for (const rel of targets) {
  const dir = join(SRC_ROOT, rel);
  const file = join(dir, 'index.html');
  const html = readFileSync(file, 'utf8');
  const { title, date, tags, categories, body } = extract(html);

  const slug = basename(dir);
  let md = td.turndown(body.innerHTML);

  const assets = readdirSync(dir).filter((f) => f !== 'index.html');
  if (assets.length) {
    const assetDir = join(OUT_POSTS, slug);
    mkdirSync(assetDir, { recursive: true });
    for (const a of assets) copyFileSync(join(dir, a), join(assetDir, a));
    md = md.replace(/!\[([^\]]*)\]\((?:\.\/)?([^)\/]+\.(?:png|jpg|jpeg|gif|webp|svg))\)/gi, '![$1]($2)');
  }

  const dateStr = date ? date.slice(0, 19).replace('T', ' ') : '';
  const front = [
    '---',
    `title: ${title.replace(/ \| .*$/, '').replace(/"/g, "'")}`,
    dateStr ? `date: ${dateStr}` : null,
    `categories:${yamlList(categories)}`,
    `tags:${yamlList(tags)}`,
    '---',
    ''
  ]
    .filter((l) => l !== null)
    .join('\n');

  const out = join(OUT_POSTS, `${slug}.md`);
  writeFileSync(out, front + '\n' + md.trim() + '\n', 'utf8');
  console.log(`OK  ${slug}.md  (${md.length} chars, ${assets.length} assets)`);
}
