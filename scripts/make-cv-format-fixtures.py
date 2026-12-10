"""Builds the FAKE CV fixtures e2e/fixtures/cv-vi.{txt,md,odt,rtf} and cv-legacy.doc (no real person). Run: python3 scripts/make-cv-format-fixtures.py"""
import struct
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

OUT = Path(__file__).resolve().parent.parent / "e2e" / "fixtures"
# Same fake CV as cv-vi.docx.
LINES = [
    "Nguyen Van Mau", "Backend Developer", "mau.nguyen@example.com | 0900 000 000 | Ha Noi", "",
    "KINH NGHIEM", "Cong ty Vi Du - Backend Developer (03/2022 - nay)", "- Xay dung API don hang bang Java va Spring Boot", "",
    "HOC VAN", "Dai hoc Vi Du - Ky su Cong nghe thong tin (2018 - 2022)", "", "KY NANG", "Java, SQL",
]
# Plain text needs 200+ chars to count as a CV; pad with extra fake bullets.
LINES[7:7] = ["- Toi uu truy van SQL, giam thoi gian phan hoi cua he thong don hang", "- Viet kiem thu don vi va tich hop lien tuc bang Jenkins"]
TEXT = "\n".join(LINES) + "\n"

(OUT / "cv-vi.txt").write_text(TEXT, encoding="utf-8")
(OUT / "cv-vi.md").write_text(TEXT, encoding="utf-8")


def rtf_escape(s):
    return "".join(c if c.isascii() and c not in "\\{}" else "\\u%d?" % ord(c) for c in s)


body = "".join(rtf_escape(l) + "\\par\n" for l in LINES)
(OUT / "cv-vi.rtf").write_text("{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 Arial;}}\\f0\\fs22\n" + body + "}\n", encoding="ascii")

NS = ('xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
      'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"')
paras = "".join("<text:p>%s</text:p>" % escape(l) for l in LINES if l)
content = f'<?xml version="1.0" encoding="UTF-8"?><office:document-content {NS} office:version="1.2"><office:body><office:text>{paras}</office:text></office:body></office:document-content>'
MIME = "application/vnd.oasis.opendocument.text"
manifest = ('<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">'
            f'<manifest:file-entry manifest:full-path="/" manifest:media-type="{MIME}"/>'
            '<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>')
with zipfile.ZipFile(OUT / "cv-vi.odt", "w") as z:
    z.writestr(zipfile.ZipInfo("mimetype"), MIME, compress_type=zipfile.ZIP_STORED)
    z.writestr("content.xml", content, compress_type=zipfile.ZIP_DEFLATED)
    z.writestr("META-INF/manifest.xml", manifest, compress_type=zipfile.ZIP_DEFLATED)


def dir_entry(name, kind, left=0xFFFFFFFF, right=0xFFFFFFFF, child=0xFFFFFFFF, start=0xFFFFFFFE, size=0):
    raw = name.encode("utf-16-le") + b"\x00\x00" if name else b""
    return (raw.ljust(64, b"\x00") + struct.pack("<HBB", len(raw), kind, 1) + struct.pack("<III", left, right, child)
            + b"\x00" * 16 + b"\x00" * 4 + b"\x00" * 16 + struct.pack("<IQ", start, size))


# Minimal OLE2 (CFB v3): header, one FAT sector, one directory sector with Root Entry + an EMPTY "WordDocument" stream.
# Not a real Word file: the AI service only reads directory entry names.
header = (b"\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1" + b"\x00" * 16 + struct.pack("<HHHHH", 0x3E, 3, 0xFFFE, 9, 6) + b"\x00" * 6
          + struct.pack("<IIIIIIIII", 0, 1, 1, 0, 4096, 0xFFFFFFFE, 0, 0xFFFFFFFE, 0)
          + struct.pack("<109I", *([0] + [0xFFFFFFFF] * 108)))
fat = struct.pack("<II", 0xFFFFFFFD, 0xFFFFFFFE).ljust(512, b"\xff")
directory = (dir_entry("Root Entry", 5, child=1) + dir_entry("WordDocument", 2)).ljust(512, b"\x00")
(OUT / "cv-legacy.doc").write_bytes(header + fat + directory)
