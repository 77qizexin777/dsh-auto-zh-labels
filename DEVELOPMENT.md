# 开发与更新流程

1. 只在 F 盘项目目录里改代码；改前读文件，必要时先复制一份备份。
2. 每次改动后运行：

```bash
node --check index.js
node --check client.js
node selftest.mjs
```

3. 涉及前端显示时，用独立无头浏览器打开本地 DSH，抓 `console` 与 `pageerror`，确认没有启动报错。
4. 更新已安装插件时，先向用户说明改了什么、是否需要重启 DSH；得到确认后只重启一次，不用反复移除/添加 bundle 来热重载。
5. 出错时先看浏览器控制台、DSH 启动日志和插件源码，再下结论。
6. 修改第三方插件（node_modules）前备份原文件，保留差异记录。
7. 发布前更新版本号和 README；不提交 git commit 或修改用户私有配置，除非用户明确要求。
