import MarkdownIt from 'markdown-it';
import { createClient } from './admin/github.js';
import { getToken, clearToken, login, verify } from './admin/auth.js';
import { parsePost, buildPost, toLocalInput, fromLocalInput, slugify } from './admin/markdown.js';
import { commitPost, watchBuild } from './admin/publish.js';
import { currentTheme, toggleTheme, watchSystemTheme } from './admin/theme.js';

const cfg = document.body.dataset;
const md = new MarkdownIt({ html: true, linkify: true });

const el = (id) => document.getElementById(id);
const ui = {
  loginView: el('login-view'),
  loginBtn: el('login-btn'),
  loginError: el('login-error'),
  editorView: el('editor-view'),
  userBox: el('user-box'),
  userName: el('user-name'),
  userAvatar: el('user-avatar'),
  logoutBtn: el('logout-btn'),
  themeBtn: el('theme-btn'),
  newBtn: el('new-post-btn'),
  postList: el('post-list'),
  title: el('field-title'),
  slug: el('field-slug'),
  date: el('field-date'),
  tags: el('field-tags'),
  categories: el('field-categories'),
  editor: el('editor'),
  preview: el('preview'),
  statusbar: el('statusbar'),
  statusText: el('status-text'),
  statusLink: el('status-link'),
  publishBtn: el('publish-btn')
};

const state = {
  client: null,
  slugTouched: false,
  pendingImages: new Map(),
  stopWatch: null
};

function setStatus(text, isError) {
  ui.statusText.textContent = text;
  ui.statusText.classList.toggle('is-error', Boolean(isError));
}

function backToLogin(message) {
  clearToken();
  state.client = null;
  if (state.stopWatch) state.stopWatch();

  ui.editorView.hidden = true;
  ui.statusbar.hidden = true;
  ui.userBox.hidden = true;
  ui.logoutBtn.hidden = true;
  ui.loginView.hidden = false;
  ui.loginBtn.disabled = false;
  ui.loginError.textContent = message;
  ui.loginError.hidden = false;
}

function isAuthError(err) {
  return err.status === 401;
}

function setStatusLink(url, label) {
  ui.statusLink.hidden = !url;
  if (url) {
    ui.statusLink.href = url;
    ui.statusLink.textContent = label || '查看';
  }
}

function renderPreview() {
  let html = md.render(ui.editor.value);
  for (const [name, image] of state.pendingImages) {
    html = html.replaceAll(`src="${name}"`, `src="${image.url}"`);
  }
  ui.preview.innerHTML = html;
}

function splitList(value) {
  return value.split(/[,，]/).map((v) => v.trim()).filter(Boolean);
}

function currentSlug() {
  return slugify(ui.slug.value || ui.title.value);
}

function resetEditor() {
  ui.title.value = '';
  ui.slug.value = '';
  ui.date.value = toLocalInput();
  ui.tags.value = '';
  ui.categories.value = '';
  ui.editor.value = '';
  state.slugTouched = false;
  state.pendingImages.clear();
  [...ui.postList.children].forEach((li) => li.classList.remove('is-active'));
  renderPreview();
  setStatus('新文章');
  setStatusLink(null);
}

async function loadPosts() {
  ui.postList.innerHTML = '';

  let files = [];
  try {
    files = await state.client.list(cfg.postsDir);
  } catch (err) {
    if (isAuthError(err)) return backToLogin('登录已失效，请重新登录');
    setStatus(`读取文章列表失败：${err.message}`, true);
    return;
  }

  files
    .filter((f) => f.type === 'file' && f.name.endsWith('.md'))
    .sort((a, b) => b.name.localeCompare(a.name))
    .forEach((file) => {
      const li = document.createElement('li');
      li.textContent = file.name.replace(/\.md$/, '');
      li.addEventListener('click', () => openPost(file, li));
      ui.postList.appendChild(li);
    });
}

async function openPost(file, li) {
  setStatus(`载入 ${file.name}…`);

  try {
    const raw = await state.client.read(file.path);
    const { front, body } = parsePost(raw);

    ui.title.value = front.title || '';
    ui.slug.value = file.name.replace(/\.md$/, '');
    ui.date.value = toLocalInput(front.date);
    ui.tags.value = [].concat(front.tags || []).join(', ');
    ui.categories.value = [].concat(front.categories || []).join(', ');
    ui.editor.value = body;

    state.slugTouched = true;
    state.pendingImages.clear();
    [...ui.postList.children].forEach((item) => item.classList.toggle('is-active', item === li));

    renderPreview();
    setStatus(`已载入 ${file.name}`);
    setStatusLink(null);
  } catch (err) {
    if (isAuthError(err)) return backToLogin('登录已失效，请重新登录');
    setStatus(`载入失败：${err.message}`, true);
  }
}

function insertAtCursor(text) {
  const start = ui.editor.selectionStart;
  const end = ui.editor.selectionEnd;
  ui.editor.value = ui.editor.value.slice(0, start) + text + ui.editor.value.slice(end);
  ui.editor.selectionStart = ui.editor.selectionEnd = start + text.length;
  renderPreview();
}

async function addImages(files) {
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;

    const bytes = new Uint8Array(await file.arrayBuffer());
    const name = uniqueImageName(file.name || `image-${Date.now()}.png`);

    state.pendingImages.set(name, { bytes, url: URL.createObjectURL(file) });
    insertAtCursor(`![${name}](${name})\n`);
  }
}

function uniqueImageName(original) {
  const clean = original.replace(/[<>:"|?*\\/]/g, '').replace(/\s+/g, '-');
  if (!state.pendingImages.has(clean)) return clean;

  const dot = clean.lastIndexOf('.');
  const stem = dot > 0 ? clean.slice(0, dot) : clean;
  const ext = dot > 0 ? clean.slice(dot) : '';
  let i = 1;
  while (state.pendingImages.has(`${stem}-${i}${ext}`)) i++;
  return `${stem}-${i}${ext}`;
}

async function publish() {
  const title = ui.title.value.trim();
  if (!title) {
    setStatus('请先填写标题', true);
    return;
  }

  if (state.stopWatch) state.stopWatch();
  ui.publishBtn.disabled = true;
  setStatus('提交中…');
  setStatusLink(null);

  const slug = currentSlug();
  const markdown = buildPost(
    {
      title,
      date: fromLocalInput(ui.date.value),
      tags: splitList(ui.tags.value),
      categories: splitList(ui.categories.value)
    },
    ui.editor.value
  );

  const images = [...state.pendingImages].map(([name, image]) => ({ name, bytes: image.bytes }));

  try {
    const sha = await commitPost(state.client, {
      postsDir: cfg.postsDir,
      slug,
      markdown,
      images,
      message: `post: ${title}`
    });

    state.pendingImages.clear();
    setStatus('已提交，等待构建…');

    state.stopWatch = watchBuild(state.client, sha, ({ state: phase, text, url }) => {
      setStatus(text, phase === 'failed' || phase === 'error');
      if (url) setStatusLink(url, '构建日志');

      if (phase === 'success') {
        ui.publishBtn.disabled = false;
        setStatusLink(cfg.siteUrl, '打开站点');
        loadPosts();
      } else if (phase === 'failed' || phase === 'error') {
        ui.publishBtn.disabled = false;
      }
    });
  } catch (err) {
    ui.publishBtn.disabled = false;
    if (isAuthError(err)) return backToLogin('登录已失效，请重新登录后再提交');
    setStatus(`提交失败：${err.message}`, true);
  }
}

async function enterEditor(token) {
  state.client = createClient(token, cfg.repoOwner, cfg.repoName, cfg.branch);

  const user = await verify(state.client);

  ui.userName.textContent = user.login;
  ui.userAvatar.src = user.avatar_url;
  ui.userBox.hidden = false;
  ui.logoutBtn.hidden = false;
  ui.loginView.hidden = true;
  ui.editorView.hidden = false;
  ui.statusbar.hidden = false;

  resetEditor();
  await loadPosts();
}

function bindEvents() {
  ui.themeBtn.addEventListener('click', () => {
    ui.themeBtn.title = toggleTheme() === 'dark' ? '切换到浅色' : '切换到深色';
  });

  ui.loginBtn.addEventListener('click', async () => {
    ui.loginError.hidden = true;
    ui.loginBtn.disabled = true;

    try {
      const token = await login(cfg.oauthBase);
      await enterEditor(token);
    } catch (err) {
      backToLogin(err.message);
    } finally {
      ui.loginBtn.disabled = false;
    }
  });

  ui.logoutBtn.addEventListener('click', () => {
    clearToken();
    location.reload();
  });

  ui.newBtn.addEventListener('click', resetEditor);

  ui.title.addEventListener('input', () => {
    if (!state.slugTouched) ui.slug.value = slugify(ui.title.value);
  });

  ui.slug.addEventListener('input', () => {
    state.slugTouched = true;
  });

  ui.editor.addEventListener('input', renderPreview);

  ui.editor.addEventListener('paste', (event) => {
    const files = [...(event.clipboardData?.files || [])];
    if (files.length) {
      event.preventDefault();
      addImages(files);
    }
  });

  ui.editor.addEventListener('dragover', (event) => {
    event.preventDefault();
    ui.editor.classList.add('is-dropping');
  });

  ui.editor.addEventListener('dragleave', () => ui.editor.classList.remove('is-dropping'));

  ui.editor.addEventListener('drop', (event) => {
    event.preventDefault();
    ui.editor.classList.remove('is-dropping');
    addImages([...event.dataTransfer.files]);
  });

  ui.publishBtn.addEventListener('click', publish);
}

async function init() {
  document.documentElement.dataset.theme = currentTheme();
  ui.themeBtn.title = currentTheme() === 'dark' ? '切换到浅色' : '切换到深色';
  watchSystemTheme((theme) => {
    document.documentElement.dataset.theme = theme;
  });

  bindEvents();

  const token = getToken();
  if (!token) return;

  try {
    await enterEditor(token);
  } catch (err) {
    backToLogin(err.message);
  }
}

init();