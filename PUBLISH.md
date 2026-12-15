# 发布清单

发布前需要准备：

1. 在 GitHub 创建仓库，建议名称为 `dsh-auto-zh-labels`。
2. 把仓库地址填进 package.json 的 `repository`、`homepage`、`bugs`。
3. 确认 `npm whoami` 或登录 npm：
   - `npm login`
   - `npm pack --dry-run`
   - `npm publish`
4. 首次发布前把 `LICENSE` 和 README 一并提交。

## 当前状态（2026-12-15）

已完成：
- GitHub 仓库 https://github.com/77qizexin777/dsh-auto-zh-labels
- 标签 v0.1.6 与 Release（含 tgz 附件）
- `dsh plugin add github:77qizexin777/dsh-auto-zh-labels` 可用

未完成：npm 发布。

原因：npm 网站的注册页由 Cloudflare 保护，代理出口 IP（80.174.118.153）与家宽 IP（183.228.229.174）都被判定为可疑，注册页返回「访问暂时受限」。npm 已关闭命令行建号（legacy auth），所以只能走网页注册。

可行路径（按成功率）：
1. 无痕窗口重试（排除浏览器扩展干扰 Cloudflare 脚本）
2. 手机流量注册（运营商 IP）
3. 挂几天等 Cloudflare 标记过期
4. 换一个 IP 干净的代理节点

账号信息（已备）：用户名 qizexin，邮箱 2938189380@qq.com

注册成功后发布：
```bash
npm login --registry https://registry.npmjs.org
npm publish --access public --registry https://registry.npmjs.org
```
注意：本机 .npmrc 指向淘宝镜像，那是只读的，必须显式指定官方源。
