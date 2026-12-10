"""Builds the FAKE CV fixtures in e2e/fixtures (no real person): cv-vi.{txt,md,odt,rtf}, cv-vi-diacritics.{txt,odt}, cv-legacy.doc and the
broken files the server must refuse (renamed OLE, encrypted DOCX/ODT, bad text encodings, HTML, embedded object).
Run: python3 scripts/make-cv-format-fixtures.py"""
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

# Same fake CV with Vietnamese diacritics (multibyte UTF-8), to check accented text survives the round trip.
DIA = [
    "Nguyễn Văn Mẫu", "Lập trình viên Backend", "mau.nguyen@example.com | 0900 000 000 | Hà Nội", "",
    "KINH NGHIỆM", "Công ty Ví Dụ - Lập trình viên Backend (03/2022 - nay)", "- Xây dựng API đơn hàng bằng Java và Spring Boot",
    "- Tối ưu truy vấn SQL, giảm thời gian phản hồi của hệ thống đơn hàng", "- Viết kiểm thử đơn vị và tích hợp liên tục bằng Jenkins", "",
    "HỌC VẤN", "Đại học Ví Dụ - Kỹ sư Công nghệ thông tin (2018 - 2022)", "", "KỸ NĂNG", "Java, SQL",
]
DIA_TEXT = "\n".join(DIA) + "\n"
(OUT / "cv-vi-diacritics.txt").write_text(DIA_TEXT, encoding="utf-8")
# Files the server refuses (415): wrong encodings and an HTML page named .txt.
(OUT / "cv-utf16-nobom.txt").write_bytes(DIA_TEXT.encode("utf-16-le"))
(OUT / "cv-cp1258.txt").write_bytes(DIA_TEXT.encode("cp1258", "replace"))
(OUT / "cv-html.txt").write_text(f"<!doctype html><html><body><p>{escape(TEXT)}</p></body></html>\n", encoding="utf-8")
(OUT / "cv-vi.txt").write_text(TEXT, encoding="utf-8")
(OUT / "cv-vi.md").write_text(TEXT, encoding="utf-8")


def rtf_escape(s):
    return "".join(c if c.isascii() and c not in "\\{}" else "\\u%d?" % ord(c) for c in s)


body = "".join(rtf_escape(l) + "\\par\n" for l in LINES)
(OUT / "cv-vi.rtf").write_text("{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 Arial;}}\\f0\\fs22\n" + body + "}\n", encoding="ascii")

NS = ('xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
      'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" '
      'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"')
MIME = "application/vnd.oasis.opendocument.text"
XML = '<?xml version="1.0" encoding="UTF-8"?>'


def odt(path, lines, extra_body="", entry_extra="", extra_files=()):
    paras = "".join("<text:p>%s</text:p>" % escape(l) for l in lines if l)
    content = f'{XML}<office:document-content {NS} office:version="1.2"><office:body><office:text>{paras}{extra_body}</office:text></office:body></office:document-content>'
    manifest = (f'{XML}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">'
                f'<manifest:file-entry manifest:full-path="/" manifest:media-type="{MIME}"/>'
                f'<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml">{entry_extra}</manifest:file-entry></manifest:manifest>')
    files = [("mimetype", MIME, zipfile.ZIP_STORED), ("content.xml", content, zipfile.ZIP_DEFLATED), ("META-INF/manifest.xml", manifest, zipfile.ZIP_DEFLATED)]
    files += [(n, c, zipfile.ZIP_DEFLATED) for n, c in extra_files]
    with zipfile.ZipFile(path, "w") as z:  # fixed timestamps: the output is reproducible
        for name, data, method in files:
            z.writestr(zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0)), data, compress_type=method)


odt(OUT / "cv-vi.odt", LINES)
odt(OUT / "cv-vi-diacritics.odt", DIA)
ENCRYPTION = '<manifest:encryption-data manifest:checksum-type="SHA1/1K" manifest:checksum="AAAA"><manifest:algorithm manifest:algorithm-name="http://www.w3.org/2001/04/xmlenc#aes256-cbc" manifest:initialisation-vector="AAAA"/></manifest:encryption-data>'
odt(OUT / "cv-encrypted.odt", LINES, entry_extra=ENCRYPTION)
odt(OUT / "cv-embedded.odt", LINES, extra_body='<draw:frame><draw:object xlink:href="./Object 1"/></draw:frame>',
    extra_files=[("Object 1/content.xml", f'{XML}<office:document-content {NS} office:version="1.2"><office:body/></office:document-content>')])


def dir_entry(name, kind, left=0xFFFFFFFF, right=0xFFFFFFFF, child=0xFFFFFFFF, start=0xFFFFFFFE, size=0):
    raw = name.encode("utf-16-le") + b"\x00\x00" if name else b""
    return (raw.ljust(64, b"\x00") + struct.pack("<HBB", len(raw), kind, 1) + struct.pack("<III", left, right, child)
            + b"\x00" * 16 + b"\x00" * 4 + b"\x00" * 16 + struct.pack("<IQ", start, size))


# Minimal OLE2 (CFB v3): header, one FAT sector, one directory sector with Root Entry + EMPTY streams with the given names.
# Not a real Word file: the AI service only reads directory entry names.
def cfb(*streams):
    header = (b"\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1" + b"\x00" * 16 + struct.pack("<HHHHH", 0x3E, 3, 0xFFFE, 9, 6) + b"\x00" * 6
              + struct.pack("<IIIIIIIII", 0, 1, 1, 0, 4096, 0xFFFFFFFE, 0, 0xFFFFFFFE, 0)
              + struct.pack("<109I", *([0] + [0xFFFFFFFF] * 108)))
    fat = struct.pack("<II", 0xFFFFFFFD, 0xFFFFFFFE).ljust(512, b"\xff")
    entries = [dir_entry("Root Entry", 5, child=1)]
    for i, name in enumerate(streams, start=1):
        entries.append(dir_entry(name, 2, right=i + 1 if i < len(streams) else 0xFFFFFFFF))
    return header + fat + b"".join(entries).ljust(512, b"\x00")


legacy = cfb("WordDocument")
(OUT / "cv-legacy.doc").write_bytes(legacy)
(OUT / "cv-legacy-renamed.docx").write_bytes(legacy)  # content detection: the server must still answer legacy_doc
(OUT / "cv-encrypted.docx").write_bytes(cfb("EncryptionInfo", "EncryptedPackage"))
