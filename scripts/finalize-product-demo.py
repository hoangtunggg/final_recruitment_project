"""Package executed local evidence only. Does not open any benchmark data or predictions."""
import hashlib
import importlib.util
import json
import shutil
import subprocess
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'ml-service/artifacts-e5/product-demo-v1'


def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def result(path):
    text = Path(path).read_text()
    assert '### Error' not in text, path
    assert '### Result\n' in text, path
    return json.loads(text.split('### Result\n', 1)[1].splitlines()[0])


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    logs = OUT / 'logs'
    logs.mkdir(exist_ok=True)
    browser = {phase: result(f'/tmp/product-browser-{phase}-final.log') for phase in ['candidate', 'employer', 'admin']}
    assert len(browser['candidate']['checks']) == 12
    assert len(browser['employer']['checks']) == 10
    assert len(browser['admin']['checks']) == 17
    assert len(result('/tmp/product-screenshots.log')['screenshots']) == 9
    (OUT / 'browser-results.json').write_text(json.dumps(browser, ensure_ascii=False, indent=2) + '\n')
    assert '12 passed' in Path('/tmp/product-regression-final.log').read_text()
    assert '✓ built' in Path('/tmp/product-build-latest.log').read_text()
    lint = Path('/tmp/product-eslint.log').read_text()
    assert not lint.strip() or '0 errors' in lint
    subprocess.run(['git', 'diff', '--check'], cwd=ROOT, check=True)
    api = json.loads((OUT / 'api-results.json').read_text())
    assert len(api['checks']) == 31 and all(row['status'] == 'PASS' for row in api['checks'])
    for name in ['product-browser-candidate-final', 'product-browser-employer-final', 'product-browser-admin-final', 'product-regression-final', 'product-build-latest', 'product-eslint', 'product-screenshots']:
        shutil.copyfile('/tmp/' + name + '.log', logs / (name + '.log'))
    for name in ['product-model-memory.txt', 'product-free.txt', 'product-docker-stats.jsonl', 'product-vmstat.txt', 'product-db-evidence.txt', 'product-redis-evidence.txt']:
        shutil.copyfile('/tmp/' + name, OUT / name)
    diagnostics = OUT / 'diagnostics'
    diagnostics.mkdir(exist_ok=True)
    for name in ['product-overflow.log', 'product-employer-overflow2.log', 'product-saved-debug.log']:
        if Path('/tmp/' + name).is_file():
            shutil.copyfile('/tmp/' + name, diagnostics / name)
    (diagnostics / 'auth-before-fix.json').write_text(json.dumps({'observed': 'Account blocked by admin; previous JWT still read /users/profile', 'http_status_before_fix': 200, 'after_fix_tests': ['blocked_existing_jwt_profile', 'blocked_existing_jwt_matching', 'changed_role_revokes_existing_jwt'], 'source': 'Bounded fictional-account HTTP reproduction during this task; account restored active after reproduction'}, indent=2) + '\n')
    spec = importlib.util.spec_from_file_location('invariants', ROOT / 'scripts/verify-product-invariants.py')
    invariants = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(invariants)
    frozen = invariants.verify()
    before = json.loads(Path('/tmp/product-invariants-before.json').read_text())
    assert before == frozen
    (OUT / 'frozen-integrity.json').write_text(json.dumps(frozen, indent=2) + '\n')
    status = subprocess.run(['bash', 'scripts/product-demo.sh', 'ps', '--format', 'json'], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    (OUT / 'compose-status.jsonl').write_text(status)
    statuses = [json.loads(line) for line in status.splitlines() if line.strip()]
    assert len(statuses) == 13
    assert all(row['State'] == 'running' and row.get('Health') in ('healthy', '') for row in statuses)
    metrics = api['http_single_request_ms']
    summary = {'decision': 'LOCAL_PRODUCT_DEMO_READY', 'production_approved': False,
        'api_checks_passed': 31, 'browser_checks_passed': 39, 'regression_tests_passed': 12,
        'build': 'PASS', 'targeted_lint': '0 errors, 1 existing fast-refresh warning',
        'responsive': ['1440x900', '768x1024', '390x844'], 'screenshots': 9,
        'http_individual_samples_ms': metrics, 'frozen_invariants': 'UNCHANGED',
        'locked_state': 'COMPLETE/evaluations=1', 'dataset': 'SYNTHETIC_RESEARCH_LIMITED', 'acquisition': 'DATASET_BLOCKED',
        'unexecuted': ['full default staging E2E suite', 'full repository lint', 'fresh CPU image build on a clean machine', 'latest all-services cold build via startup script', 'production deployment/load/quality-gate reevaluation', 'optional interview/voice/Google-sign-in integrations']}
    (OUT / 'acceptance-results.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n')
    files = [ROOT / name for name in ['README.md', '.gitignore', 'compose.product-demo.yaml', 'Dockerfile.product-demo', 'Dockerfile.product-demo.dockerignore', 'design-system/MASTER.md', 'index.html', 'tailwind.config.js',
        'microservices/application-service/src/server.js', 'microservices/application-service/src/resume-access.js',
        'microservices/shared/src/index.js', 'microservices/job-service/src/server.js', 'microservices/company-service/src/server.js',
        'microservices/user-service/src/server.js', 'microservices/user-service/migrations/002_saved_items.sql',
        'microservices/gateway/nginx.conf', 'microservices/matching-service/product_demo.py', 'microservices/matching-service/test_product_memo.py', 'microservices/matching-service/Dockerfile.dockerignore',
        'src/App.jsx', 'src/index.css', 'src/context/SavedJobsContext.jsx', 'src/pages/UserDashboard.jsx',
        'src/pages/public/JobDetailPage.jsx', 'src/pages/public/job-detail/JobDetailHeader.jsx', 'src/pages/public/job-detail/JobApplicationModal.jsx', 'src/pages/public/job-detail/useJobApplication.js',
        'src/components/candidate/JobMatchAnalysis.jsx', 'src/components/candidate/MatchEvidence.jsx', 'src/components/employer/ApplicantRanking.jsx', 'src/components/employer/ApplicantTracker.jsx',
        'src/components/dashboard/ResumeTextEditor.jsx', 'src/components/dashboard/ResumeManager.jsx', 'src/components/dashboard/useCandidateResumes.js',
        'src/pages/admin/CompanyManagement.jsx', 'src/pages/admin/AdminLayout.jsx', 'src/components/admin/AdminSidebar.jsx', 'src/components/ui/PageHeader.jsx',
        'src/components/layout/Navbar.jsx', 'src/components/layout/navbar/NavbarMobileMenu.jsx', 'src/services/jobService.js']]
    files += list((ROOT / 'scripts').glob('*product*.*'))
    files += list((ROOT / 'docs/product-demo').glob('*'))
    files += [ROOT / f'src/i18n/locales/{lang}/{name}.json' for lang in ['vi', 'en'] for name in ['public', 'admin']]
    files += list((ROOT / 'output/playwright').glob('product-*.png'))
    files += [path for path in OUT.rglob('*') if path.is_file() and path.name != 'PROVENANCE_MANIFEST.json']
    image = subprocess.run(['docker', 'image', 'inspect', 'job-portal-matching-e5:requirement-v2', '--format', '{{.Id}}'], capture_output=True, text=True, check=True).stdout.strip()
    manifest = {'created_at': datetime.now(ZoneInfo('Asia/Ho_Chi_Minh')).isoformat(),
        'scope': 'isolated fictional local product; no benchmark inspection/evaluation; see report for aborted broad build-context limitation', 'cpu_image_id': image,
        'files': {str(path.relative_to(ROOT)): sha(path) for path in sorted(set(files)) if path.is_file()}}
    (OUT / 'PROVENANCE_MANIFEST.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
