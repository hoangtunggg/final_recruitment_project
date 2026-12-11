"""Generates the synthetic OCR fixtures in e2e/fixtures: cv-vi.png, cv-scan.pdf, cv-mixed.pdf.

Fake person only (Nguyễn Văn Mẫu, example.com, 0900 000 000). Deterministic: no RNG, fixed angle 1.2 deg, blur 0.6.
Run from the repo root:
  docker run --rm -v "$PWD":/w -w /w python:3.11-slim sh -c "apt-get update -qq && apt-get install -y -qq fonts-dejavu-core && pip install -q Pillow==13.0.0 && python scripts/make-cv-ocr-fixtures.py"
"""
import io
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(__file__).resolve().parent.parent / "e2e" / "fixtures"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
DPI = 200
A4 = (1654, 2339)  # A4 at 200 DPI
ANGLE = 1.2
BLUR = 0.6

PAGE_ONE = [
    ("#", "Nguyễn Văn Mẫu"),
    ("", "Kỹ sư phần mềm"),
    ("", "Email: mau.nguyen@example.com | Điện thoại: 0900 000 000"),
    ("", "Địa điểm: Hà Nội"),
    ("#", "Kinh nghiệm"),
    ("", "Công ty Mẫu Một, Kỹ sư phần mềm, 2021 - nay"),
    ("", "- Xây dựng dịch vụ API bằng Python và FastAPI cho hệ thống tuyển dụng"),
    ("", "- Giảm thời gian phản hồi của trang tìm việc từ 900 ms xuống 300 ms"),
    ("", "- Viết kiểm thử tự động và quy trình triển khai liên tục"),
    ("#", "Học vấn"),
    ("", "Đại học Mẫu, Cử nhân Công nghệ thông tin, 2017 - 2021"),
]
PAGE_TWO = [
    ("#", "Kỹ năng"),
    ("", "Python, JavaScript, SQL, Docker, Git"),
    ("#", "Dự án"),
    ("", "Cổng việc làm mẫu, nhóm 4 người, 2022"),
    ("", "- Thiết kế cơ sở dữ liệu và các điểm cuối REST cho hồ sơ ứng viên"),
    ("", "- Viết tài liệu hướng dẫn cho người dùng mới"),
    ("#", "Chứng chỉ"),
    ("", "Chứng chỉ tiếng Anh mẫu, 2020"),
]
MIXED_ASCII = [
    "Nguyen Van Mau",
    "Software Engineer",
    "Email: mau.nguyen@example.com | Phone: 0900 000 000 | Location: Ha Noi",
    "EXPERIENCE",
    "Sample Company One, Software Engineer, 2021 - present",
    "- Built API services in Python and FastAPI for a recruiting platform.",
    "- Reduced the response time of the job search page from 900 ms to 300 ms.",
    "- Wrote automated tests and a continuous delivery pipeline for the team.",
    "EDUCATION",
    "Sample University, BSc Information Technology, 2017 - 2021",
]


def render(rows, rotate=True):
    """One white A4 page with the rows in black, optionally rotated and slightly blurred like a scan."""
    page = Image.new("L", A4, 255)
    draw = ImageDraw.Draw(page)
    y = 140
    for kind, text in rows:
        font = ImageFont.truetype(FONT_BOLD if kind == "#" else FONT, 52 if kind == "#" else 34)
        y += 30 if kind == "#" else 0
        draw.text((150, y), text, font=font, fill=0)
        y += 80 if kind == "#" else 58
    if rotate:
        page = page.rotate(ANGLE, resample=Image.BICUBIC, expand=False, fillcolor=255)
    return page.filter(ImageFilter.GaussianBlur(BLUR))


def jpeg_bytes(image):
    buf = io.BytesIO()
    image.save(buf, "JPEG", quality=80)
    return buf.getvalue()


def mixed_pdf(ascii_lines, image):
    """Hand-written minimal PDF: page 1 = Helvetica text, page 2 = one DCTDecode image."""
    jpg = jpeg_bytes(image)
    text_ops = ["BT", "/F1 12 Tf", "14 TL", "56 780 Td"] + [f"({line.replace('(', ' ').replace(')', ' ')}) Tj T*" for line in ascii_lines] + ["ET"]
    content1 = "\n".join(text_ops).encode("latin-1")
    content2 = b"q 595 0 0 842 0 0 cm /Im1 Do Q"
    w, h = image.size
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R 6 0 R] /Count 2 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length %d >>\nstream\n" % len(content1) + content1 + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im1 7 0 R >> >> /Contents 8 0 R >>",
        b"<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /DCTDecode /Length %d >>\nstream\n" % (w, h, len(jpg)) + jpg + b"\nendstream",
        b"<< /Length %d >>\nstream\n" % len(content2) + content2 + b"\nendstream",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objs, start=1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % number + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)
    for offset in offsets:
        out += b"%010d 00000 n \n" % offset
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)
    return bytes(out)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    first, second = render(PAGE_ONE), render(PAGE_TWO)
    first.save(OUT / "cv-vi.png", dpi=(DPI, DPI), optimize=True)
    first.save(OUT / "cv-scan.pdf", "PDF", resolution=DPI, save_all=True, append_images=[second], quality=75)
    rest = PAGE_TWO
    (OUT / "cv-mixed.pdf").write_bytes(mixed_pdf(MIXED_ASCII, render(rest)))
    for name in ("cv-vi.png", "cv-scan.pdf", "cv-mixed.pdf"):
        print(name, (OUT / name).stat().st_size)


if __name__ == "__main__":
    main()
