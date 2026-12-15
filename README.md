# dsh-auto-zh-labels

> **本项目基于 [dsh-zh-layer](https://github.com/Lin-AxiomSight/dsh-zh-layer) 改写，原作者 [Lin-AxiomSight](https://github.com/Lin-AxiomSight)。**
> 代码的元数据包装与 HTTP 校验部分来自该项目，版权归其作者所有，按其 MIT 许可使用。
> 界面注入目标为 [@kirkchinese/dsh-capability-catalog](https://github.com/kirkchinese/dsh-capability-catalog)，作者 [kirkchinese](https://github.com/kirkchinese)。
> 详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

给 DeepSeek Harness 里**后来新增的插件和技能**自动起简短中文名，显示在能力目录和插件列表里。只改显示层，不改技能调用名，也不改 SKILL.md。

## 与原项目的区别

原项目 dsh-zh-layer 的做法是：装好插件后在设置页**手动点按钮**，让模型翻译插件名、命令名和技能名。

本项目改成了**自动**：DSH 启动后定期扫描，发现新装的插件、新加的技能或描述有变化的条目，自动用默认模型起中文名和一句话说明，不需要手动触发；并额外把中文名注入到能力目录弹窗里。

## 效果

- 能力目录弹窗「本会话的能力」里的技能名显示成中文短名；鼠标悬停显示中文一句话总结，下面附英文原名。
- 悬停总结的生成方式：先读英文原文，翻译意思，再总结成一句中文；摘要跟着标签一起缓存。
- 插件列表里新装插件显示中文名和一句话说明（通过包装 DSH 的插件元数据实现）。
- 装新插件或新增技能后，默认启动 12 秒后扫一遍；之后每 5 分钟检查一次。
- 内置 34 个常用技能的中文短名（沿用之前的手动标签），新条目用默认模型自动起名。
- 手动改过的名字会锁定，自动流程不覆盖。

## 安装

### 从 GitHub 安装（推荐，已发布）

```bash
dsh plugin --profile web add github:77qizexin777/dsh-auto-zh-labels
```

### 下载发布包安装

从 [Releases](https://github.com/77qizexin777/dsh-auto-zh-labels/releases) 下载 `dsh-auto-zh-labels-0.1.6.tgz`，然后：

```bash
dsh plugin --profile web add ./dsh-auto-zh-labels-0.1.6.tgz
```

### 从插件市场安装（推荐，无需代理）

在 DSH 里：**插件 → Discover → 添加索引源**，粘贴这个地址：

```
https://gcore.jsdelivr.net/gh/77qizexin777/dsh-auto-zh-labels@main/market/index.json
```

然后搜索「自动中文标签」安装即可。装上后重启 DSH 或用插件页的重新加载。

> 这个地址走 jsDelivr 的 gcore 节点。走代理的环境也可以换成
> `https://raw.githubusercontent.com/77qizexin777/dsh-auto-zh-labels/main/market/index.json`。

### 从 npm 安装（尚未发布）

包已备好但还没推到 npm，发布后可用：

```bash
dsh plugin --profile web add dsh-auto-zh-labels
```

## 安装（本地开发）

把本目录放到 profile 的 node_modules（或建 junction），再在 profile 的 package.json 里加上：

```json
"dependencies": {
  "dsh-auto-zh-labels": "link:F:/漏洞/dsh-auto-zh-labels"
},
"dsh": {
  "profile": {
    "bundles": [..., "dsh-auto-zh-labels"]
  }
}
```

改完重启 DSH，或让 DSH 重新加载插件。进入「设置 → 中文标签」可以看到开关、扫描按钮和中文名编辑器。

## 配置

- 数据文件：`~/.dsh/auto-zh-labels/labels.json`
- 设置文件：`~/.dsh/auto-zh-labels/settings.json`
- 默认设置：自动命名开，每 5 分钟检查一次，每轮最多 20 条。
- 自动命名会调用 DSH 当前配置的默认模型，只发送条目的名称和公开描述，不发送会话内容。
- 提示词里要求模型给 10 字以内的功能短名（如「看抖音」「安卓付费墙」）和 60 字以内的一句话说明。
- 如果还没配默认模型，会在设置页显示错误，等模型可用后自动重试。

## 实现

- `index.js`：宿主端。注册 HTTP API（令牌 + 同源校验）、定时扫描技能目录（`~/.dsh/skills`、`~/.agents/skills` 等）与已装插件、调用默认模型起名和总结悬停说明、保存 JSON、包装 `pluginPackages.metaOf` 和 `pluginManager.listBundles`。
- `client.js`：浏览器端。注册「设置 → 中文标签」页；用 MutationObserver 把能力目录里的 `.cc-row-name` 改成中文短名；定时同步最新标签。
- `seed-labels.json`：34 个已有技能的中文名种子。
- `selftest.mjs`：不依赖 DSH 的模拟自检。

## 自动维护规则

- 描述变了（技能升级、插件更新说明）会自动重新命名并重写说明；手动改过的名字锁定，不参与自动更新。
- 卸载插件或技能后，标签连续 3 轮扫描未出现才删除，避免误删。
- 标签文件和设置文件写不进去时会明确报错，不会假装保存成功。

## 已知限制

- 能力目录面板是第三方插件（@kirkchinese/dsh-capability-catalog），我们用 DOM 层显示中文；它自己的搜索框按英文原名和英文摘要过滤，用中文搜索可能搜不到新条目。
- 「中文标签」设置页里的列表只展示当前种子和已生成条目；首次启动时会给已装的插件补中文名，第一轮可能一次生成 20 条。
- DSH 的插件元数据接口如果改版，插件列表里的中文名可能需要跟着适配。

## 致谢与出处

本项目的代码**不是全部原创**，主要在原作者 **[Lin-AxiomSight](https://github.com/Lin-AxiomSight)** 的 [dsh-zh-layer](https://github.com/Lin-AxiomSight/dsh-zh-layer)（MIT，Copyright (c) 2026 Lin-AxiomSight）基础上改写而成。沿用与改写的具体范围逐项列在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)，其中：

- `bareNameOf`、`readJson`、`originHost` 为原样沿用
- `writeJsonAtomic`、`sendJson`、`requestHost`、`readBody`、`mergeDisplayMeta`、`markWrapper`（源自其 `markWithSymbol`）、`installOfficialMeta`、`installBundleMeta` 及 HTTP 令牌与同源校验部分为改写

本项目相对 dsh-zh-layer 的差异在于：从「人工点按钮翻译」改为「自动扫描新插件与新技能并用默认模型命名」，并针对能力目录弹窗做 DOM 层注入。

界面注入的目标是 [@kirkchinese/dsh-capability-catalog](https://github.com/kirkchinese/dsh-capability-catalog)（MIT，Copyright (c) 2026 kirkchinese）；本项目只依赖它渲染出的 DOM 约定，未复制其源代码。

同时参考过（未复制代码）：[dsh-skill-workbench](https://github.com/wangyanan520/dsh-skill-workbench)、[dsh-skill-palette](https://github.com/AlLHHH/dsh-skill-palette)、[dsh-skill-i18n](https://github.com/reed90911/dsh-skill-i18n)，它们分别解决了「技能中文显示与管理面板」「独立的技能选择器」「技能描述翻译」这三类相邻问题。

## 许可

MIT。本项目及其沿用的第三方代码均以 MIT 许可发布，第三方版权声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
