# 网页写作后台

浏览器打开 **https://oauth.xiaorangblog.cn/admin/**，用 GitHub 账号登录后即可写文章、拖图、提交，提交后 GitHub Actions 自动构建并发布到 `xiaorangblog.cn`。
只有本仓库的 collaborator 能提交，权限由 GitHub API 校验。

## 架构

```
浏览器 https://oauth.xiaorangblog.cn/admin/   （自有服务器 Caddy 托管静态页）
      │  同源调用 /auth /callback 换取 token（Node 服务）
      │
      └──提交 md/图片──▶ GitHub API ──push main──▶ Actions (pages.yml) ──▶ GitHub Pages
```

后台没有放在博客站点里，原因有二：

- `*.workers.dev` 国内不可达，OAuth 端点只能自建
- GitHub Pages 自定义域的 HTTPS 证书未签发，明文页面存放 token 有被劫持风险

自有服务器已有 Let's Encrypt 证书，索性把后台和 OAuth 端点放在同一个域下，顺带省掉跨域。

## 服务端组成

| 位置 | 内容 |
| --- | --- |
| `/srv/xiaorang-admin/` | 后台静态文件（`admin/index.html`、`css/admin.css`、`js/admin.js`） |
| `/opt/xiaorang-oauth/oauth-server.js` | 零依赖 Node 服务，监听 `127.0.0.1:8787` |
| `/etc/xiaorang-oauth.env` | Client ID / Secret 等环境变量，权限 600 |
| `/etc/systemd/system/xiaorang-oauth.service` | 开机自启，异常自动重启 |
| `/etc/caddy/Caddyfile` | 托管静态页 + 反代 `/auth` `/callback` `/healthz`，自动续签证书 |

仓库里的 `deploy/` 是后三份文件的源。

## 日常同步

改了后台页面或前端逻辑后：

```bash
npm run admin:deploy      # 打包并 scp 到服务器，立即生效
```

改了 `deploy/` 下的服务端文件：

```bash
scp deploy/oauth-server.js relay:/opt/xiaorang-oauth/oauth-server.js
ssh relay "sudo systemctl restart xiaorang-oauth"

scp deploy/Caddyfile relay:/tmp/Caddyfile
ssh relay "sudo cp /tmp/Caddyfile /etc/caddy/Caddyfile && sudo systemctl reload caddy"
```

排查：

```bash
ssh relay "systemctl status xiaorang-oauth; sudo journalctl -u xiaorang-oauth -n 50"
curl https://oauth.xiaorangblog.cn/healthz   # 应返回 ok
```

## 前置条件（已完成，换服务器时重做）

1. DNS：`oauth` A 记录指向服务器 IP
2. 云安全组放行 TCP 80、443
3. GitHub OAuth App：callback 填 `https://oauth.xiaorangblog.cn/callback`，Device Flow 与 token 过期都关闭
4. GitHub Pages 的 Source 设为 GitHub Actions，流水线见 `.github/workflows/pages.yml`

## 用法

- **新建文章**：填标题（文件名自动生成，可手改）、日期、标签、分类，正文写 Markdown，右侧实时预览。
- **编辑旧文**：左侧点文章名载入，front-matter 会自动填回表单。
- **插图**：往编辑区拖图片或直接粘贴，正文自动插入 `![name](name)`。提交时图片写入 `source/_posts/<文件名>/`，与本地 `post_asset_folder` 规则一致。
- **提交**：点「提交并构建」，正文与图片打成**一个 commit** 推到 `main`，随后状态栏轮询 Actions，构建完成给出站点链接。

## 注意

- token 存在浏览器 localStorage，公共电脑用完点「退出」。
- 页面已加 `noindex`，且 `_config.yml` 的 `skip_render` 排除了 `admin/**`。
- 同名文件会被覆盖；改标题不会删除旧文件，删文仍走本地 Git。
