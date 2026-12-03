# CodeArts Agent × 昇腾在线推理演示

按 [演示提纲](../ppt.md) 制作的五页中英双语 HTML 演示。直接用浏览器打开 `index.html` 即可预览。底部控制栏的 **EN / 中文** 切换语言，左右方向键翻页，按 **G** 打开目录，按 **F** 切换全屏。

## 接入 P3 录屏

1. 把 MP4 和封面图放到 `assets/`。
2. 在 `content/recording.html` 中，把 `data-recording-src` 和 `data-recording-poster` 填为相对项目根目录的路径，例如 `assets/demo.mp4` 和 `assets/demo-poster.jpg`。封面图可选。
3. 按视频顺序填写三个章节按钮的 `data-recording-time`，单位为秒，允许小数。第一个章节通常填 `0`，其余时间取各片段实际起点。
4. 运行 `npm run build` 后打开第四页，点击播放并检查章节高亮、跳转和离页暂停。未填写视频路径时，页面显示可切换的章节预览。

## 只改内容

编辑 `content/deck.json`，然后执行：

```sh
npm run build
python3 -m http.server 8798 --bind 127.0.0.1
```

打开 `http://127.0.0.1:8798/`。双语演示可加 `?lang=en` 打开英文，指定页加 `#slide=2`。

- `content/deck.json` 存放产品、章节和各页内容。双语文字使用 `{"zh":"中文","en":"English"}`，仅中文版设置 `"bilingual": false`。
- `css/`：画布、组件和英文样式。
- `js/`：翻页、目录、全屏、双语和轻量流程动效。
- `content/shell.html`：公共 HTML 骨架；增加自定义页面时使用 `custom` 类型和独立片段。
- `index.html`、`js/config.js`、`js/translations.js` 是生成文件；请修改内容文件再生成。
- 默认 build 仅生成多文件网页。用户明确要求后才使用导出命令；单文件 HTML 内嵌样式、图片和脚本，可直接打开。

支持 cover/cards/metrics/architecture/comparison/table/workflow/image/custom/closing。closing 提供纯白致谢页，中文版的 `thanks` 和 `vision` 可使用中文字符串。业务文案放在内容文件，复杂布局可用组件或 custom 片段。

## 检查

Node.js 20+、Python 3；普通生成和构建不需要安装运行依赖。Windows 可把命令中的 `python3` 改为本机的 `python`。

```sh
npm test
# 浏览器检查需要安装 Playwright 及浏览器，或使用已有 Chromium
npm install --no-save playwright
npx playwright install chromium
DECK_URL=http://127.0.0.1:8798/index.html npm run test:browser
```

可设置 `BROWSER_EXECUTABLE` 指向已有 Chromium。浏览器检查覆盖已启用的语言、三种视口、目录、翻页、动效暂停/完整展示、离页停止、减少动态效果和打印。逐页截图输出到 `qa/slides/`，中文与英文总览分别为 `qa/contact-zh.png` 和 `qa/contact-en.png`。

## 一键导出

制作完成后提示用户也可以导出单文件 HTML 或 PDF；除非用户明确要求，否则不运行以下命令。仅导出用户指定格式。

```sh
npm run export:html
npm run export:pdf -- --lang zh
npm run export:pdf -- --lang en
npm run export -- --lang both
```

加 `--slides "1,3-5,thank-you"` 可按页码、范围或稳定 ID 选页，按参数顺序去重输出且不改原稿，HTML/PDF 都支持。

文件写入 dist/exports/，可用 `--output-dir "目标目录"` 改变位置。HTML 保留交互和已启用的语言。PDF 使用指定语言，中文版项目使用 `--lang zh`。PDF 导出使用独立浏览器设置和临时本地服务，需要 Playwright 与 Chromium。`node tools/export.cjs --help` 可查看参数。

`npm run build`、默认 npm test 和浏览器检查不导出单文件 HTML/PDF，也不构建 Cloudflare 目录。`npm run test:export:html` 与 `npm run test:export` 为显式导出验证命令。仅明确要求发布时执行下面的平台命令；普通内容和样式更新不需要修改部署适配器。平台构建检查另用 npm run test:deployment。

## Cloudflare

`deploy/cloudflare/wrangler.json` 必须使用新项目的 Worker 名称；默认无自定义域名。

```sh
npx wrangler login
npm run build:cloudflare
npx wrangler secret put ACCESS_PIN --config deploy/cloudflare/wrangler.json
npx wrangler deploy --config deploy/cloudflare/wrangler.json
```

已有授权可直接复用当前登录，无需重复登录。以上命令的 PIN 交互输入，不写入网页、内容文件或 Git。缺少 `ACCESS_PIN` 时站点返回 503；登录后签名 Cookie 有效 24 小时。PIN 更新使旧 Cookie 失效。所有静态资源都经过 Worker 检查。

本地 Worker 预览：在 `deploy/cloudflare/.dev.vars` 设置本地 `ACCESS_PIN`，再运行 `npm run dev:cloudflare`。`.dev.vars` 被 Git 忽略。本地静态预览和离线 HTML 无服务端 PIN；不要把离线文件视为受保护的发布渠道。

## Sites

`npm run build:sites` 输出 `deploy/chatgpt-sites/dist/server/index.js`，包含 PIN 处理和内嵌网页。实际发布需当前环境的 Sites 工具和新项目的托管配置，并设置 `ACCESS_PIN`。构建脚本不登录、不发布，也不生成虚构的托管清单。

## 选择演示页面

在目录点击“屏蔽页面”，勾选不演示的页面后保存。选择只影响当前浏览器的当前演示项目，刷新后保留；支持取消、恢复全部，至少保留一页。导航和打印跳过屏蔽页，正文仍可编辑。页面 id 由生成器自动补全，也可在 deck.json 显式指定；已有 id 在改标题或排序时保持不变。

`npm run test:visibility` 检查目录选择和项目隔离，需要 Playwright 与本地预览地址。
