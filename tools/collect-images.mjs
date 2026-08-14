import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, readdirSync, statSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const POSTS_DIR = resolve('source/_posts');

const MD_IMAGE = /!\[([^\]]*)\]\(\s*<?([^)>\s]+)>?(\s+"[^"]*")?\s*\)/g;
const HTML_IMAGE = /<img\b[^>]*?\ssrc\s*=\s*["']([^"']+)["'][^>]*>/gi;

function isLocalAbsolute(p) {
  return /^[a-zA-Z]:[\\/]/.test(p) || /^\\\\/.test(p) || /^file:\/\//i.test(p);
}

function toFsPath(p) {
  if (/^file:\/\//i.test(p)) return fileURLToPath(p);
  return decodeURIComponent(p).replace(/\//g, '\\');
}

function safeName(name) {
  return name.replace(/[<>:"|?*]/g, '').replace(/\s+/g, '-');
}

function uniqueName(dir, name) {
  if (!existsSync(join(dir, name))) return name;

  const ext = extname(name);
  const stem = basename(name, ext);
  let i = 1;
  while (existsSync(join(dir, `${stem}-${i}${ext}`))) i++;
  return `${stem}-${i}${ext}`;
}

function collect(mdFile) {
  const mdPath = join(POSTS_DIR, mdFile);
  const original = readFileSync(mdPath, 'utf8');
  const assetDir = join(POSTS_DIR, basename(mdFile, '.md'));

  const copied = new Map();
  const missing = [];

  const resolveOne = (raw) => {
    if (!isLocalAbsolute(raw)) return null;
    if (copied.has(raw)) return copied.get(raw);

    const src = toFsPath(raw);
    if (!existsSync(src) || !statSync(src).isFile()) {
      missing.push(raw);
      return null;
    }

    mkdirSync(assetDir, { recursive: true });
    const target = uniqueName(assetDir, safeName(basename(src)));
    copyFileSync(src, join(assetDir, target));
    copied.set(raw, target);
    return target;
  };

  let content = original.replace(MD_IMAGE, (match, alt, src, title) => {
    const name = resolveOne(src);
    return name ? `![${alt}](${name}${title || ''})` : match;
  });

  content = content.replace(HTML_IMAGE, (match, src) => {
    const name = resolveOne(src);
    return name ? match.replace(src, name) : match;
  });

  if (content !== original) writeFileSync(mdPath, content, 'utf8');

  return { copied: copied.size, missing };
}

if (!existsSync(POSTS_DIR)) process.exit(0);

let total = 0;
const warnings = [];

for (const file of readdirSync(POSTS_DIR).filter((f) => f.endsWith('.md'))) {
  const { copied, missing } = collect(file);
  if (copied) {
    total += copied;
    console.log(`[images] ${file}: ${copied} copied`);
  }
  missing.forEach((m) => warnings.push(`${file}: ${m}`));
}

if (warnings.length) {
  console.warn('[images] missing source files:');
  warnings.forEach((w) => console.warn('  ' + w));
}

if (total) console.log(`[images] ${total} file(s) imported`);
