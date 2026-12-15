"""Idempotent fictional data only, through the loopback demo gateway."""
import io
import json
import subprocess
import time
import urllib.request
import urllib.error
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parents[1]
API = 'http://localhost:8088/api'
PASSWORD = 'DemoOnly!2026'


def api(path, data=None, token=None, method=None, content_type='application/json'):
    headers = {'Content-Type': content_type}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    body = json.dumps(data).encode() if isinstance(data, dict) else data
    with urllib.request.urlopen(urllib.request.Request(API + path, data=body, headers=headers, method=method), timeout=60) as response:
        return json.load(response)


def fictional_docx():
    text = 'FICTIONAL DEMO CV. Demo Candidate. Data Engineer with 4 years of production experience. Built SQL pipelines with Apache Airflow and Python. Managed PostgreSQL databases and automated ETL testing. Bachelor of Computer Science. This is fictional demo data, not a real person.'
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        z.writestr('_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
        z.writestr('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' + escape(text) + '</w:t></w:r></w:p></w:body></w:document>')
    return out.getvalue()


def main():
    for _ in range(60):
        try:
            api('/jobs?limit=1')
            break
        except (OSError, ValueError):
            time.sleep(1)
    accounts = {}
    for name, role in [('candidate', 'jobseeker'), ('employer', 'employer'), ('admin', 'jobseeker')]:
        email = name + '@demo.example.test'
        try:
            api('/auth/register', {'name': 'Demo ' + name.title(), 'email': email, 'password': PASSWORD, 'role': role})
        except urllib.error.HTTPError as exc:
            if exc.code != 400:
                raise
        if name == 'admin':
            subprocess.run(['bash', str(ROOT / 'scripts/product-demo.sh'), 'exec', '-T', 'postgres', 'psql', '-U', 'postgres', '-d', 'identity_db', '-v', 'ON_ERROR_STOP=1', '-c', "UPDATE users SET role='admin' WHERE email='admin@demo.example.test'"], check=True, capture_output=True)
        accounts[name] = api('/auth/login', {'email': email, 'password': PASSWORD})['data']
    emp = accounts['employer']['token']
    company = api('/companies/mine', token=emp)['data']
    if not company:
        company = api('/companies', {'name': 'Fictional Demo Labs', 'location': 'Hồ Chí Minh', 'description': 'Công ty hư cấu dùng cho demo tuyển dụng, không tuyển dụng thực tế.'}, emp)['data']
    jobs = api('/jobs/my-jobs?limit=100', token=emp)['data']
    if not jobs:
        job = api('/jobs', {'company': company['name'], 'companyId': company['id'], 'title': 'Demo Data Engineer', 'location': 'Hồ Chí Minh', 'description': 'Fictional research demo. Build SQL pipelines and ETL workflows with Apache Airflow.', 'requirements': 'Required SQL and Apache Airflow. At least 3 years of data engineering experience.', 'skills': 'SQL, Apache Airflow, Python', 'experience': 'Mid Level', 'type': 'Full-time', 'salary': '20-30 triệu', 'status': 'Published'}, emp)['data']
    else:
        job = jobs[0]
    if job.get('approvalStatus') != 'approved':
        api('/jobs/' + job['id'], {'approvalStatus': 'approved'}, accounts['admin']['token'], method='PUT')
    candidate = accounts['candidate']
    cv_path = ROOT / 'docs/product-demo/fictional-candidate.docx'
    cv_path.parent.mkdir(parents=True, exist_ok=True)
    cv_path.write_bytes(fictional_docx())
    cvs = api('/resumes', token=candidate['token'])['data']
    if not cvs:
        boundary = 'product-demo-fixture-boundary'
        body = (f'--{boundary}\r\nContent-Disposition: form-data; name="resume"; filename="fictional-candidate.docx"\r\nContent-Type: application/vnd.openxmlformats-officedocument.wordprocessingml.document\r\n\r\n'.encode() + cv_path.read_bytes() + f'\r\n--{boundary}--\r\n'.encode())
        cv = api('/resumes/upload', body, candidate['token'], content_type='multipart/form-data; boundary=' + boundary)['data']
    else:
        cv = cvs[0]
    apps = api('/applications/email/' + candidate['email'], token=candidate['token'])['data']
    if not any(a['jobId'] == job['id'] and a['status'] != 'withdrawn' for a in apps):
        api('/applications', {'jobId': job['id'], 'resumeId': cv['id'], 'applicantName': candidate['name'], 'skills': 'SQL, Apache Airflow, Python', 'experience': '4 years', 'coverLetter': 'Fictional demo application only.'}, candidate['token'])
    state = {'scope': 'isolated-fictional-local', 'jobId': job['id'], 'resumeId': cv['id'], 'companyId': company['id'], 'accounts': {name: {k: user[k] for k in ['id', 'email', 'role']} for name, user in accounts.items()}}
    (ROOT / 'docs/product-demo/fixtures.json').write_text(json.dumps(state, ensure_ascii=False, indent=2) + '\n')
    print('Fictional demo fixtures ready. No real personal data. See docs/product-demo/README.vi.md.')


if __name__ == '__main__':
    main()
