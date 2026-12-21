"""Export the full microservices repository study notes."""
from pathlib import Path
import re
import sys
from docx import Document
from docx.shared import Cm, Pt
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

base = Path(__file__).resolve().parent
web = '--web' in sys.argv
output_name = 'Chuyen-sau-web-API-luu-tru-E5' if web else 'So-tay-bao-ve-HireReady'
doc = Document()
section = doc.sections[0]
section.page_width, section.page_height = Cm(21), Cm(29.7)
section.left_margin, section.right_margin = Cm(2.4), Cm(2)
section.top_margin, section.bottom_margin = Cm(2), Cm(2)
for name, size in [('Normal', 12), ('Heading 1', 18), ('Heading 2', 15), ('Heading 3', 13)]:
    style = doc.styles[name]
    style.font.name = 'Times New Roman'
    style.font.size = Pt(size)
    style.paragraph_format.line_spacing = 1.12
    style.paragraph_format.space_after = Pt(5)
footer = section.footer.paragraphs[0]
footer.alignment = 2
field = OxmlElement('w:fldSimple')
field.set(qn('w:instr'), 'PAGE')
footer._p.append(field)
doc.add_heading('WEB, API, LƯU TRỮ VÀ E5' if web else 'SỔ TAY BẢO VỆ HIREREADY', 0)
doc.add_paragraph('Tìm hiểu mã nguồn HireReady theo kiến trúc microservices')
doc.add_paragraph('Lộ trình đọc\n1. File web và chuỗi gọi\n2. API và nghiệp vụ\n3. PostgreSQL, MinIO, Redis và artifact\n4. Model local, dataset và fine-tuning' if web else 'Lộ trình đọc\n1. Bản đồ repository và môi trường chạy\n2. Web, dữ liệu và nghiệp vụ\n3. Huấn luyện và đánh giá E5\n4. Phỏng vấn và CV Studio\n5. 64 câu phản biện và demo')
doc.add_paragraph('Nguồn đối chiếu là mã và artifact development tại commit a6b32eb. Tài liệu dùng để học, cần trình bày đóng góp cá nhân đúng với công việc đã thực hiện.')


def clean(text):
    return text.replace('**', '').replace('`', '')


sources = ['05-Web-y-nghia-file-va-luong-goi.md', '06-Web-API-va-nghiep-vu.md', '07-Luu-tru-DB-MinIO-Redis-va-artifact.md', '08-AI-local-dataset-va-finetune.md'] if web else ['00-Ban-do-repo-microservices.md', '01-Nam-vung-he-thong.md', '02-Nam-vung-E5.md', '04-Phong-van-CV-Studio.md', '03-Luyen-phan-bien-va-demo.md']
for name in sources:
    doc.add_page_break()
    lines = (base / name).read_text().splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.startswith('```'):
            kind = line[3:]
            content = []
            i += 1
            while i < len(lines) and not lines[i].startswith('```'):
                content.append(lines[i])
                i += 1
            if kind == 'mermaid':
                text = ('Trình duyệt → API Gateway → các dịch vụ theo nghiệp vụ → PostgreSQL, MinIO, Redis. Matching dùng FastAPI và E5.'
                        if 'flowchart' in '\n'.join(content) else
                        'UI gửi ID và JWT → xác minh tài khoản → đọc CV/JD theo quyền → hash nội dung → tra kết quả lưu → nếu thiếu thì trích xuất, chấm E5 và lưu → trả bằng chứng cho UI.')
                doc.add_paragraph(text)
            else:
                for text in content:
                    p = doc.add_paragraph(text)
                    p.paragraph_format.space_after = Pt(1)
                    for run in p.runs:
                        run.font.name = 'Consolas'
                        run.font.size = Pt(9)
        elif line.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                row = [clean(x.strip()) for x in lines[i].strip('|').split('|')]
                if not all(re.fullmatch(r'[-: ]+', x) for x in row):
                    rows.append(row)
                i += 1
            table = doc.add_table(rows=0, cols=len(rows[0]))
            table.style = 'Table Grid'
            for j, values in enumerate(rows):
                cells = table.add_row().cells
                for cell, value in zip(cells, values):
                    p = cell.paragraphs[0]
                    p.paragraph_format.space_after = Pt(3)
                    r = p.add_run(value)
                    r.font.size = Pt(10)
                    r.bold = j == 0
            continue
        elif line.startswith('#'):
            level = len(line) - len(line.lstrip('#'))
            doc.add_heading(clean(line[level:].strip()), min(level, 3))
        elif line:
            p = doc.add_paragraph(clean(line))
            if line.startswith('**'):
                p.runs[0].bold = True
        i += 1
doc.save(base / (output_name + '.docx'))
