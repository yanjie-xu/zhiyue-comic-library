import contextlib
import io
import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from build import build

TODAY = date(2026, 12, 1)
BOOK = "madhyamakavatara"


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


def issue(content, number, **overrides):
    identifier = f"{number:03d}"
    folder = content / "books" / BOOK / "episodes" / identifier
    path = folder / "metadata.json"
    write(path, dict({
        "id": identifier,
        "title_zh": f"测试第 {number} 期",
        "title_en": f"Test issue {number}",
        "alt_zh": "测试图形",
        "alt_en": "Test shapes",
        "published_at": "2026-12-01",
        "status": "published",
        "image": "original.png",
        "transcript_en": "Bilingual reader fixture.",
    }, **overrides))
    art = Image.new("RGB", (480, 720), "#eee5d7")
    draw = ImageDraw.Draw(art)
    draw.rectangle((30, 30, 450, 390), fill="#a45842")
    draw.text((50, 50), f"TEST ISSUE {identifier} / A", fill="white")
    draw.rectangle((30, 450, 450, 690), fill="#436d68")
    draw.text((50, 470), f"TEST ISSUE {identifier} / B", fill="white")
    art.save(folder / "original.png")
    return path


def fixture(content):
    write(content / "library.json", {"books": [BOOK], "images": {"widths": [240, 460], "format": "lossless-webp"}})
    write(content / "books" / BOOK / "book.json", {
        "id": BOOK, "title_zh": "入中论", "title_en": "Introduction to the Middle Way",
        "series_zh": "颂词小问答", "series_en": "Little Notes",
        "description_zh": "专用于测试。", "description_en": "Browser test fixture.",
    })
    for number in range(1, 4):
        issue(content, number)


class Publishing(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.content = self.root / "content"
        self.output = self.root / "site"
        self.reports = self.root / "reports"
        fixture(self.content)

    def publish(self, preview=False):
        with contextlib.redirect_stdout(io.StringIO()):
            build(self.content, self.output, self.reports, TODAY, preview)
        return json.loads((self.output / "library.json").read_text(encoding="utf-8"))["books"][0]

    def test_latest_updates_with_fourth_and_filters_drafts_and_future(self):
        self.assertEqual(self.publish()["latest"], "003")
        issue(self.content, 4)
        issue(self.content, 5, status="draft")
        issue(self.content, 6, published_at="2026-12-02")
        book = self.publish()
        self.assertEqual(book["latest"], "004")
        self.assertEqual([item["id"] for item in book["episodes"]], ["004", "003", "002", "001"])
        self.assertFalse((self.output / "media" / BOOK / "005").exists())
        self.assertFalse((self.output / "media" / BOOK / "006").exists())
        self.assertFalse(list(self.output.rglob("original.png")))
        comic = book["episodes"][0]["comic"]
        self.assertEqual((comic["width"], comic["height"]), (480, 720))
        with Image.open(self.output / comic["zoom"]) as full:
            original = self.content / "books" / BOOK / "episodes" / "004" / "original.png"
            with Image.open(original) as source:
                self.assertEqual(full.tobytes(), source.tobytes())
        self.assertEqual(self.publish(preview=True)["latest"], "005")

    def test_bad_metadata_keeps_previous_site(self):
        self.publish()
        before = (self.output / "library.json").read_bytes()
        issue(self.content, 4, title_en="")
        with self.assertRaisesRegex(ValueError, "title_en"):
            self.publish()
        self.assertEqual((self.output / "library.json").read_bytes(), before)

    def test_nonstandard_dimensions_keep_full_image(self):
        path = issue(self.content, 4)
        Image.new("RGB", (380, 908)).save(path.parent / "original.png")
        comic = self.publish()["episodes"][0]["comic"]
        self.assertEqual((comic["width"], comic["height"]), (380, 908))

    def test_missing_published_image_blocks_build(self):
        path = issue(self.content, 4)
        (path.parent / "original.png").unlink()
        with self.assertRaisesRegex(ValueError, "image missing"):
            self.publish()


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--browser-fixture":
        target = Path(sys.argv[2]).resolve()
        with tempfile.TemporaryDirectory() as temporary:
            content = Path(temporary) / "content"
            fixture(content)
            build(content, target / "site-three", target / "reports", TODAY, False)
            issue(content, 4)
            issue(content, 5, status="draft")
            build(content, target / "site", target / "reports", TODAY, False)
    else:
        unittest.main()
