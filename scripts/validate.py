import argparse
import json
import re
from datetime import date
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
OPTIONAL = {
    "verse_zh", "verse_en", "description_zh", "description_en",
    "transcript_zh", "transcript_en", "credits",
}


def read_json(path):
    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
        if not isinstance(data, dict):
            raise ValueError("expected a JSON object")
        return data
    except (OSError, ValueError) as error:
        raise ValueError(f"{path}: {error}") from error


def require(condition, path, message):
    if not condition:
        raise ValueError(f"{path}: {message}")


def strings(data, keys, path):
    for key in keys:
        require(isinstance(data.get(key), str) and data[key].strip(), path, f"invalid {key}")


def image_path(folder, name, optional=False):
    require(isinstance(name, str) and name == Path(name).name and "/" not in name
            and "\\" not in name and Path(name).suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"},
            folder, f"invalid image filename: {name!r}")
    path = folder / name
    if optional and not path.exists():
        return path, None
    require(path.is_file() and not path.is_symlink(), path, "image missing or symlinked")
    try:
        with Image.open(path) as image:
            require(image.format in {"PNG", "JPEG", "WEBP"} and image.n_frames == 1, path, "unsupported image")
            size = ImageOps.exif_transpose(image).size
        require(min(size) >= 100, path, f"image too small: {size}")
        return path, size
    except OSError as error:
        raise ValueError(f"{path}: {error}") from error


def load_content(root, today, preview=False):
    settings = read_json(root / "library.json")
    library_cover = image_path(root, settings["cover"])[0] if "cover" in settings else None
    books = settings.get("books")
    require(isinstance(books, list) and all(isinstance(item, str) and re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", item) for item in books)
            and len(books) == len(set(books)), root, "invalid or duplicate book IDs")
    images = settings.get("images", {})
    require(isinstance(images, dict), root, "invalid images settings")
    widths = images.get("widths", [480, 900, 1440, 2200])
    quality = images.get("quality", 94)
    format_name = images.get("format", "webp")
    require(isinstance(widths, list) and widths and all(type(w) is int and 100 <= w <= 4096 for w in widths)
            and type(quality) is int and 1 <= quality <= 100 and format_name in ("webp", "lossless-webp", "png"),
            root, "invalid image widths, quality or format")
    collection = []
    for book_id in books:
        folder = root / "books" / book_id
        book = read_json(folder / "book.json")
        keys = [f"{field}_{lang}" for field in ("title", "series", "description") for lang in ("zh", "en")]
        strings(book, keys, folder)
        require(book.get("id") == book_id, folder, "book ID must match directory")
        entry = {key: book[key] for key in keys}
        entry.update(id=book_id, episodes=[])
        if "cover" in book:
            entry["_cover"], _ = image_path(folder, book["cover"])
        episodes = folder / "episodes"
        for issue in sorted(episodes.iterdir() if episodes.exists() else [], reverse=True):
            require(issue.is_dir() and not issue.is_symlink() and re.fullmatch(r"[0-9]{3,}", issue.name)
                    and issue.name == f"{int(issue.name):03d}" and int(issue.name) > 0, issue, "invalid episode directory")
            data = read_json(issue / "metadata.json")
            strings(data, ("title_zh", "title_en", "alt_zh", "alt_en"), issue)
            strings(data, OPTIONAL & data.keys(), issue)
            require(data.get("id") == issue.name and data.get("status") in ("draft", "published"), issue, "invalid episode ID or status")
            published = data.get("published_at")
            require(isinstance(published, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", published), issue, "use YYYY-MM-DD for published_at")
            try:
                issue_date = date.fromisoformat(published)
            except ValueError as error:
                raise ValueError(f"{issue}: invalid published_at") from error
            draft = data["status"] == "draft"
            source, _ = image_path(issue, data.get("image"), optional=draft and not preview)
            item = {key: data[key] for key in ("id", "title_zh", "title_en", "alt_zh", "alt_en", "published_at", *(OPTIONAL & data.keys()))}
            entry["episodes"].append({
                **item, "_source": source, "_draft": draft,
                "_visible": issue_date <= today and (preview or not draft),
            })
        entry["episodes"].sort(key=lambda item: int(item["id"]), reverse=True)
        collection.append(entry)
    return collection, sorted(set(widths)), quality, format_name, library_cover


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Validate comic metadata and image inputs")
    parser.add_argument("--content", type=Path, default=ROOT / "content")
    parser.add_argument("--preview", action="store_true")
    args = parser.parse_args()
    try:
        books, *_ = load_content(args.content, date.today(), args.preview)
        print(f"Validated {len(books)} book(s), {sum(len(book['episodes']) for book in books)} episode(s).")
    except (OSError, ValueError) as error:
        parser.exit(1, f"Validation failed: {error}\n")
