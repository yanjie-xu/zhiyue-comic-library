# 每周出版手册

## 1. 准备整张长图

每期准备一张已排版的高清 PNG、JPEG 或 WebP。保留比例和边缘，在原图上完成版式调整。将母版单独归档。公开仓库里只提交已获授权的整图文件。

## 2. 添加期数

以第 006 期为例，在 `content/books/madhyamakavatara/episodes/006/` 放入整图及 `metadata.json`。目录名和 `id` 一致，使用至少三位数字。已公开的网址依赖这两个 ID。

```json
{
  "id": "006",
  "title_zh": "填入本期的中文问题？",
  "title_en": "Enter this issue’s question in English?",
  "published_at": "2026-12-01",
  "status": "draft",
  "image": "original.png",
  "alt_zh": "用一句话描述图中的主要内容",
  "alt_en": "Describe the main contents of the comic in one sentence."
}
```

中英文标题直接使用漫画中本期的主问题。《入中论》颂词小问答使用第一格的问句。标题过长时可酌情精简，保留原来的用词和意思。图片文件名须包含扩展名，并与 `image` 完全一致。可选填写 `verse_zh`、`verse_en`、`description_zh`、`description_en`、`transcript_zh`、`transcript_en` 和 `credits`。颂词和文字稿会出现在读者可以展开的区块中。

## 3. 检查预览

```sh
python scripts/validate.py --preview
python scripts/build.py --preview
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

打开 `http://127.0.0.1:8000/?book=madhyamakavatara&episode=006`。检查标题、长图上下边缘、手机上的文字清晰度、高清放大和分享链接。查看 `reports/publishing.txt` 中的实际像素尺寸。预览会显示日期已到的草稿。需要提前检查排期时，给构建命令加 `--today YYYY-MM-DD` 并指定一个排期已到的日期。

## 4. 发布与复查

确认素材授权、双语标题及日期后，把 `status` 改为 `published`。执行 `python scripts/validate.py` 和 `python scripts/build.py`。提交新的期数目录，推送至 `main`，到 Actions 等待构建、测试和部署完成。打开线上漫画馆确认首页、最新一期、固定网址和 Google Sites 嵌入。

`published_at` 到达后，由下一次成功部署纳入正式站点。排期日当天可在 Actions 手动运行工作流。一旦部署，新一期会自动进入书架索引和目录。若有误，恢复原文件或暂改回 `draft` 后重新部署。
