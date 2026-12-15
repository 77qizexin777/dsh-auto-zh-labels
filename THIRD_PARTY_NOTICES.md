# 第三方声明 / Third-Party Notices

本项目（dsh-auto-zh-labels）的代码并非全部原创，以下项目的代码被沿用或改写，按其许可证要求在此保留版权声明。

## dsh-zh-layer

- 项目：https://github.com/Lin-AxiomSight/dsh-zh-layer
- 许可证：MIT
- 版权：Copyright (c) 2026 Lin-AxiomSight
- 沿用范围（`index.js`）：

| 本项目的函数 | 来源 | 说明 |
| --- | --- | --- |
| `bareNameOf` | 同名函数 | 原样沿用，未修改 |
| `readJson` | 同名函数 | 原样沿用，未修改 |
| `originHost` | 同名函数 | 原样沿用，未修改 |
| `writeJsonAtomic` | 同名函数 | 改写：临时文件名加了时间戳 |
| `sendJson` | 同名函数 | 改写：content-type 加了 charset |
| `requestHost` | 同名函数 | 改写：对 headers 做了空值保护 |
| `readBody` | 同名函数 | 改写：仅格式化差异 |
| `markWrapper` | `markWithSymbol` | 改写：重命名，去掉 enumerable:false |
| `mergeDisplayMeta` | 同名函数 | 改写：去掉其显示模式分支，改为固定输出 {en, zh} |
| `installOfficialMeta` | 同名函数 | 改写：包装对象由模块级改为运行时实例 |
| HTTP 接口的令牌与同源校验（`guard` / `tokenOk`） | `guard` / `hasToken` | 改写：请求头名与令牌来源不同 |

以下 MIT 许可文本适用于上述被沿用的部分：

```
MIT License

Copyright (c) 2026 Lin-AxiomSight

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## @kirkchinese/dsh-capability-catalog

- 项目：https://github.com/kirkchinese/dsh-capability-catalog
- 许可证：MIT
- 版权：Copyright (c) 2026 kirkchinese
- 说明：本项目的浏览器端通过该类插件渲染出的 DOM 约定（`.cc-row-name`、`[class*="itemName"]`）注入中文显示，**未复制其源代码**。其界面文案与结构变化可能影响本插件的行为。

```
MIT License

Copyright (c) 2026 kirkchinese

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 其他

- `seed-labels.json` 中的 34 条中文本地化名称由本项目作者根据各 skill 的公开描述自行撰写，未取自上述项目。
