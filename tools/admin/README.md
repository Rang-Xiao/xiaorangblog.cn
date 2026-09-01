# 网页写作后台

浏览器打开 `https://xiaorangblog.cn/admin/`，用 GitHub 账号登录后即可写文章、拖图、提交，提交后 GitHub Actions 自动构建并发布。
只有本仓库的 collaborator 能提交，权限由 GitHub API 校验。

## 一次性配置

### 1. 确认 GitHub Pages 走 Actions 部署

仓库 Settings → Pages → Build and deployment → Source 为 **GitHub Actions**（当前已是）。
流水线见 `.github/workflows/pages.yml`，push `main` 或手动 `Run workflow` 都会触发。

### 2. 建 GitHub OAuth App

GitHub Settings → Developer settings → OAuth Apps → New OAuth App：

- Application name：随意
- Homepage URL：`https://xiaorangblog.cn`
- Authorization callback URL：`https://<你的worker子域>.workers.dev/callback`

记下 Client ID，再 Generate a new client secret。

### 3. 部署 Worker

Cloudflare Dashboard → Workers & Pages → Create Worker，把 `tools/oauth-worker.js` 全文粘进去部署。
然后在该 Worker 的 Settings → Variables 里加：

| 名称 | 类型 | 值 |
| --- | --- | --- |
| `GITHUB_CLIENT_ID` | 变量 | OAuth App 的 Client ID |
| `GITHUB_CLIENT_SECRET` | 机密 (Secret) | OAuth App 的 Client Secret |
| `ALLOWED_ORIGIN` | 变量 | `https://xiaorangblog.cn` |

`client_secret` 只存在 Worker，前端拿不到。

### 4. 填 Worker 地址

改 `source/admin/index.html` 里 `<body>` 的 `data-oauth-base`，换成 Worker 域名（不带斜杠结尾）：

```html
data-oauth-base="https://your-worker.workers.dev"
```

同一处还可改仓库、分支、文章目录等参数。改完提交，等构建完成即可使用。

## 用法

- **新建文章**：填标题（文件名自动生成，可手改）、日期、标签、分类，正文写 Markdown，右侧实时预览。
- **编辑旧文**：左侧点文章名载入，front-matter 会自动填回表单。
- **插图**：往编辑区拖图片或直接粘贴，正文自动插入 `![name](name)`。提交时图片写入 `source/_posts/<文件名>/`，与本地 `post_asset_folder` 规则一致。
- **提交**：点「提交并构建」，正文与图片打成**一个 commit** 推到 `main`，随后状态栏轮询 Actions，构建完成给出站点链接。

## 注意

- token 存在浏览器 localStorage，公共电脑用完点「退出」。
- 页面已加 `noindex`，且 `_config.yml` 的 `skip_render` 排除了 `admin/**`。
- 同名文件会被覆盖，改标题不会自动删除旧文件，需要删文仍走本地 Git。
