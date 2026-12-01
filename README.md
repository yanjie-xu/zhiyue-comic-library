# 指月漫画馆 · Zhiyue Comic Library

以漫画阅读佛教经典、颂词问答与故事。第一本书是《入中论》颂词小问答（Introduction to the Middle Way · Little Notes）。

每期用一张完整长图，电脑、平板和手机都按原比例连续阅读。书架、最近更新、往期目录和阅读器共用同一份自动生成的索引。阅读器支持方向键、高清图、独立链接和 Google Sites 嵌入。

## 本地预览

安装 Python 3.10+ 后，在项目根目录运行以下命令。Windows 下可以用可用的 `py -3` 或 Python 可执行文件替换 `python`。

```sh
python -m pip install -r requirements.txt
python scripts/build.py --preview
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

打开 [漫画馆](http://127.0.0.1:8000/) 或 [iframe 模拟页](http://127.0.0.1:8000/embed-test.html)。五期现有素材已接入本地草稿预览，实际出版日期和源图公开授权由维护者确认。`--preview` 生成的输出用于本地检查。省略 `--preview` 可生成正式站点，草稿与未来日期的内容会被排除。

## 内容结构

```text
src/                                     HTML、CSS、ES Modules、网站标识
content/library.json                     书籍列表、图片输出尺寸与质量
content/books/madhyamakavatara/
  book.json                              中英文书名、系列名、简介、可选封面
  episodes/001–005/
    metadata.json                        每期中英文标题、日期、状态及图片描述
    original.png                         每期原始长图（前五期仅在本地）
scripts/                                 元数据校验与全图处理
tests/                                   出版测试、Playwright 浏览器测试
.github/workflows/publish.yml            构建、校验、截图及 Pages 部署
dist/                                    构建后的静态站点
reports/                                 本地发布报告
test-results/                            浏览器测试输出和截图
```

新增书籍时，在 `content/books/<book-id>/book.json` 填写 `id` 及各自的中英文 `title`、`series`、`description` 字段，例如 `title_zh` 和 `title_en`。可用 `cover` 指向同目录的图片，否则使用最早一期的缩略图。在 `content/library.json` 的 `books` 数组加入 ID。书籍至少有一期可公开阅读的漫画后才会出现在正式书架。

新增单期或替换长图时，参照 [每周出版手册](PUBLISHING.md)。保留可辨认的中英文标题及替代文字。使用整张长图及原始比例。默认以高质量 WebP 生成多档宽度，高清版保留像素尺寸。需要保留源图的每个像素时，将 `images.format` 设置为 `lossless-webp` 或 `png`。可以在同一配置中调整 `images.widths` 和 `images.quality`。

## GitHub Pages

1. 创建或连接名为 `zhiyue-comic-library` 的 GitHub 仓库，将默认分支设为 `main`。
2. 在仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。确认需要公开的图片，可提交获准公开的原图，也可提交获准公开的高质量整图并把原图留在本地。前五期的 `original.png` 有单独的忽略规则，选择使用获准公开的原图后再移除相应规则。
3. 将源码、内容及工作流提交至 `main`。推送或从 **Actions → Build and publish library → Run workflow** 手动运行。PR 只构建和测试。查看部署步骤输出的 Pages URL，以及 Actions 中的测试截图和发布报告。

[GitHub Pages 自定义工作流文档](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

## Google Sites 与分享链接

将以下地址中的 `OWNER` 替换为 GitHub 用户或组织名。

| 用途 | 地址 |
| --- | --- |
| 漫画馆 | `https://OWNER.github.io/zhiyue-comic-library/` |
| 独立阅读最新一期 | `https://OWNER.github.io/zhiyue-comic-library/?book=madhyamakavatara` |
| 嵌入最新一期 | `https://OWNER.github.io/zhiyue-comic-library/?book=madhyamakavatara&embed=true` |
| 分享第 004 期 | `https://OWNER.github.io/zhiyue-comic-library/?book=madhyamakavatara&episode=004` |
| 嵌入第 004 期 | `https://OWNER.github.io/zhiyue-comic-library/?book=madhyamakavatara&episode=004&embed=true` |

- 在已有 Google Sites 教学页插入阅读器时，选择 **Insert → Embed → By URL**，粘贴嵌入地址。区块可以与教学页上的其它内容并排或上下放置，编辑者可以调整区块高度。
- 若想给读者更多阅读空间，可在 **Pages → Add → Full page embed** 新建整页嵌入。区块和整页都使用 iframe，实际高度由 Google Sites 控制。读者可以点击 **独立阅读** 在新标签页打开当前期。
- 使用无 `episode` 参数的嵌入地址，之后发布新期会自动更新。要分享固定期数，从阅读器点击 **分享** 复制独立阅读链接。
- 本地 iframe 模拟页支持调整宽高。部署后，在实际发布的 Google Sites 页面上确认桌面、手机和独立阅读入口。

[Google Sites 嵌入帮助](https://support.google.com/sites/answer/90569?hl=en)

## 校验、测试及回滚

```sh
python scripts/validate.py
python tests/test_publishing.py
python tests/test_publishing.py --browser-fixture test-results/fixture
npm install
npx playwright install chromium
npm test
```

浏览器测试通过临时 HTTP 服务器访问项目子路径，默认用明确标记的测试图验证新增第 004 期。也可在预览构建后通过 `SITE_DIR=dist` 运行相同测试。Windows PowerShell 使用 `$env:SITE_DIR = 'dist'`。截图默认输出到 `test-results/screenshots/`。

在 Actions 查看失败步骤和发布报告。上线后发现错误时，可撤销相关提交，或把该期状态改回 `draft` 后重新提交。下次成功部署会以新产物替换站点。如果误把私人原图提交到公开仓库，撤销提交无法从 Git 历史移除该文件，应按 GitHub 指引处理历史记录和缓存。
