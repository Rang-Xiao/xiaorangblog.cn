const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function parsePost(raw) {
  const match = FRONT_MATTER.exec(raw);
  if (!match) return { front: {}, body: raw };

  return { front: parseYaml(match[1]), body: raw.slice(match[0].length) };
}

function parseYaml(text) {
  const front = {};
  let currentKey = null;

  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;

    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && currentKey) {
      front[currentKey] = [].concat(front[currentKey] || [], unquote(item[1]));
      continue;
    }

    const pair = /^([\w-]+):\s*(.*)$/.exec(line);
    if (!pair) continue;

    const [, key, value] = pair;
    currentKey = key;

    if (!value) {
      front[key] = [];
    } else if (value.startsWith('[')) {
      front[key] = value
        .slice(1, value.lastIndexOf(']'))
        .split(',')
        .map((v) => unquote(v))
        .filter(Boolean);
    } else {
      front[key] = unquote(value);
    }
  }

  return front;
}

function unquote(value) {
  return value.trim().replace(/^['"]|['"]$/g, '');
}

export function buildPost({ title, date, tags, categories }, body) {
  const lines = ['---', `title: ${quote(title)}`, `date: ${date}`];

  if (tags.length) lines.push(`tags: [${tags.map(quote).join(', ')}]`);
  if (categories.length) lines.push(`categories: [${categories.map(quote).join(', ')}]`);

  lines.push('---', '');
  return `${lines.join('\n')}\n${body.replace(/^\s+/, '')}\n`;
}

function quote(value) {
  return /[:#\[\]{},'"]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value;
}

export function toLocalInput(date) {
  const d = date ? new Date(date.replace(' ', 'T')) : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function fromLocalInput(value) {
  return (value || toLocalInput()).replace('T', ' ').slice(0, 19).padEnd(19, ':00').slice(0, 19);
}

export function slugify(title) {
  return (title || 'untitled')
    .trim()
    .replace(/[<>:"|?*\\/]/g, '')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '') || 'untitled';
}
