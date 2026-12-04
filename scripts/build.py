import argparse
import json
import shutil
import tempfile
from datetime import date
from hashlib import sha256
from pathlib import Path

from PIL import Image, ImageOps
from validate import ROOT, load_content


def opened(path, preserve_alpha=False):
    with Image.open(path) as image:
        oriented = ImageOps.exif_transpose(image)
        if "A" in oriented.getbands() or "transparency" in oriented.info:
            rgba = oriented.convert("RGBA")
            if preserve_alpha:
                return rgba
            background = Image.new("RGB", rgba.size, "white")
            background.paste(rgba, mask=rgba.getchannel("A"))
            return background
        return oriented.convert("RGB")


def save(image, path, width, quality, format_name):
    if width < image.width:
        height = max(1, round(width * image.height / image.width))
        image = image.resize((width, height), Image.Resampling.LANCZOS)
    if format_name == "png":
        image.save(path, optimize=True)
    else:
        image.save(path, quality=quality, lossless=format_name == "lossless-webp", method=4)


def public_fields(data):
    return {key: value for key, value in data.items() if not key.startswith("_") and key != "episodes"}


def build(content, output, reports, today, preview):
    books, widths, quality, format_name, library_cover = load_content(content, today, preview)
    if output.is_symlink():
        raise ValueError(f"Output directory is symlinked: {output}")
    output = output.resolve()
    reports = reports.resolve()
    protected = [ROOT / "src", ROOT / "content", ROOT / "scripts", content.resolve(), reports]
    if any(output == path or output in path.parents or path in output.parents for path in protected):
        raise ValueError("Output must be separate from source, content, scripts and reports.")
    reports.mkdir(parents=True, exist_ok=True)
    output.parent.mkdir(parents=True, exist_ok=True)
    report = [f"Build date: {today}", f"Mode: {'local draft preview' if preview else 'public'}"]
    extension = "png" if format_name == "png" else "webp"
    library = []
    with tempfile.TemporaryDirectory(prefix=".build-", dir=output.parent) as temp:
        stage = Path(temp) / "site"
        shutil.copytree(ROOT / "src", stage)
        index = {"books": library, "preview": preview}
        if library_cover:
            cover = stage / "media" / f"library-cover.{extension}"
            cover.parent.mkdir()
            save(opened(library_cover, preserve_alpha=True), cover, 1200, quality, format_name)
            index["cover"] = cover.relative_to(stage).as_posix()
        for book in books:
            public = public_fields(book)
            public["episodes"] = []
            directory = stage / "media" / book["id"]
            for episode in book["episodes"]:
                label = f"{book['id']}/{episode['id']}"
                if not episode["_visible"]:
                    reason = "draft" if episode["_draft"] else f"scheduled for {episode['published_at']}"
                    report.append(f"{label}: excluded; {reason}.")
                    continue
                image = opened(episode["_source"])
                revision = sha256(episode["_source"].read_bytes()).hexdigest()[:12]
                target = directory / episode["id"]
                target.mkdir(parents=True)
                entry = public_fields(episode)
                variants = []
                for width in sorted({min(width, image.width) for width in widths}):
                    path = target / f"comic-{width}.{extension}"
                    save(image, path, width, quality, format_name)
                    variants.append([path.relative_to(stage).as_posix(), width])
                zoom = target / f"comic-hd.{extension}"
                save(image, zoom, image.width, quality, format_name)
                thumb = target / f"thumb.{extension}"
                save(image, thumb, min(440, image.width), quality, format_name)
                entry.update(draft=episode["_draft"], comic=dict(
                    width=image.width, height=image.height, variants=variants,
                    zoom=zoom.relative_to(stage).as_posix(), revision=revision), thumb=thumb.relative_to(stage).as_posix())
                public["episodes"].append(entry)
                report.append(f"{label}: {'preview' if episode['_draft'] else 'published'}; full image {image.width} × {image.height}px.")
            if public["episodes"]:
                public["latest"] = public["episodes"][0]["id"]
                public["cover"] = public["episodes"][-1]["thumb"]
                if "_cover" in book:
                    cover = directory / f"cover.{extension}"
                    artwork = opened(book["_cover"], preserve_alpha=True)
                    save(artwork, cover, min(680, artwork.width), quality, format_name)
                    public["cover"] = cover.relative_to(stage).as_posix()
                library.append(public)
        (stage / "library.json").write_text(json.dumps(index, ensure_ascii=False), encoding="utf-8")
        (stage / ".nojekyll").touch()
        if output.exists():
            if not (output / ".nojekyll").is_file() or not (output / "library.json").is_file():
                raise ValueError(f"Invalid output directory: {output}")
            backup = Path(temp) / "previous"
            output.rename(backup)
            try:
                stage.rename(output)
            except OSError:
                backup.rename(output)
                raise
        else:
            stage.rename(output)
    report.append(f"Generated {len(library)} book(s).")
    (reports / "publishing.txt").write_text("\n".join(report) + "\n", encoding="utf-8")
    print("\n".join(report))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build the Zhiyue Comic Library static site")
    parser.add_argument("--content", type=Path, default=ROOT / "content")
    parser.add_argument("--output", type=Path, default=ROOT / "dist")
    parser.add_argument("--reports", type=Path, default=ROOT / "reports")
    parser.add_argument("--today", type=date.fromisoformat, default=date.today())
    parser.add_argument("--preview", action="store_true", help="Include local drafts. Never deploy this output.")
    args = parser.parse_args()
    try:
        build(args.content, args.output, args.reports, args.today, args.preview)
    except (OSError, ValueError) as error:
        parser.exit(1, f"Build failed: {error}\n")
