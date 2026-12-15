"""Bounded live HTTP integration checks, exclusively the isolated fictional demo."""
import importlib.util
import json
import time
import urllib.error
import urllib.request
import uuid
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('seed', ROOT / 'scripts/seed-product-demo.py')
seed = importlib.util.module_from_spec(spec)
spec.loader.exec_module(seed)
api = seed.api
checks = []


def check(name, predicate):
    assert predicate, name
    checks.append({'name': name, 'status': 'PASS'})


def denied(name, path, data, token, expected, method=None):
    try:
        api(path, data, token, method)
    except urllib.error.HTTPError as exc:
        check(name, exc.code in expected)
    else:
        raise AssertionError(name + ': unexpectedly allowed')


def main():
    for attempt in range(30):
        try:
            api('/jobs?limit=1')
            request = urllib.request.Request(seed.API + '/matches/resumes/00000000-0000-4000-8000-000000000000/text', method='OPTIONS', headers={'Origin': 'http://localhost:5173', 'Access-Control-Request-Method': 'GET'})
            with urllib.request.urlopen(request, timeout=5):
                pass
            break
        except (OSError, ValueError):
            time.sleep(1)
    fixtures = json.loads((ROOT / 'docs/product-demo/fixtures.json').read_text())
    tokens = {name: api('/auth/login', {'email': name + '@demo.example.test', 'password': seed.PASSWORD})['data']['token'] for name in ['candidate', 'employer', 'admin']}
    job_id, cv_id = fixtures['jobId'], fixtures['resumeId']
    preflight = urllib.request.Request(seed.API + f'/matches/resumes/{cv_id}/text', method='OPTIONS', headers={'Origin': 'http://localhost:5173', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization'})
    with urllib.request.urlopen(preflight) as response:
        check('matching_browser_cors', response.headers.get('Access-Control-Allow-Origin') == 'http://localhost:5173')
    check('public_job_search', any(j['id'] == job_id for j in api('/jobs?search=Demo')['data']))
    check('candidate_profile_update', api('/users/profile', {'bio': 'Fictional integration fixture', 'location': 'Hồ Chí Minh'}, tokens['candidate'], 'PUT')['success'])
    check('company_profile', api('/companies/mine', token=tokens['employer'])['data']['id'] == fixtures['companyId'])
    saved = {'jobs': [{'id': job_id, 'title': 'Demo Data Engineer'}], 'companies': []}
    check('saved_items_persisted', api('/users/saved-items', saved, tokens['candidate'], 'PUT')['data'] == saved)
    check('saved_items_reload', api('/users/saved-items', token=tokens['candidate'])['data'] == saved)
    check('admin_statistics', api('/users/statistics', token=tokens['admin'])['data']['totalUsers'] >= 3)
    denied('anonymous_match_denied', f'/matches/jobs/{job_id}/resumes/{cv_id}', {}, None, [401])
    denied('candidate_cannot_admin', '/users', None, tokens['candidate'], [403])
    denied('employer_cannot_use_candidate_route', f'/matches/jobs/{job_id}/resumes/{cv_id}', {}, tokens['employer'], [403])
    email = 'isolation-' + uuid.uuid4().hex[:10] + '@example.test'
    other = api('/auth/register', {'name': 'Fictional Isolation', 'email': email, 'password': seed.PASSWORD, 'role': 'jobseeker'})['data']
    try:
        api('/users/' + other['id'] + '/status', {'status': 'blocked'}, tokens['admin'], 'PUT')
        denied('blocked_existing_jwt_profile', '/users/profile', None, other['token'], [403])
        denied('blocked_existing_jwt_matching', f'/matches/jobs/{job_id}/resumes/{cv_id}', {}, other['token'], [403])
    finally:
        api('/users/' + other['id'] + '/status', {'status': 'active'}, tokens['admin'], 'PUT')
    try:
        api('/users/' + other['id'] + '/role', {'role': 'employer'}, tokens['admin'], 'PUT')
        denied('changed_role_revokes_existing_jwt', '/users/profile', None, other['token'], [401])
        other_employer = api('/auth/login', {'email': email, 'password': seed.PASSWORD})['data']['token']
        denied('foreign_employer_ranking_denied', '/matches/jobs/' + job_id + '/ranking', {}, other_employer, [404])
        check('foreign_employer_applications_isolated', api('/applications?jobId=' + job_id, token=other_employer)['data']['applications'] == [])
    finally:
        api('/users/' + other['id'] + '/role', {'role': 'jobseeker'}, tokens['admin'], 'PUT')
    denied('cross_candidate_cv_denied', f'/matches/jobs/{job_id}/resumes/{cv_id}', {}, other['token'], [404])
    denied('foreign_resume_application_denied', '/applications', {'jobId': job_id, 'resumeId': cv_id}, other['token'], [404])
    denied('candidate_cv_download_isolation', f'/resumes/{cv_id}/download', None, other['token'], [403, 404])
    check('saved_items_owner_isolation', api('/users/saved-items', token=other['token'])['data']['jobs'] == [])
    denied('invalid_match_uuid', f'/matches/jobs/{job_id}/resumes/invalid', {}, tokens['candidate'], [400])
    job = api('/jobs/' + job_id)['data']
    denied('employer_moderation_denied', '/jobs/' + job_id, {'approvalStatus': 'approved'}, tokens['employer'], [403], 'PUT')
    denied('invalid_job_input', '/jobs/' + job_id, {'experience': 'made-up'}, tokens['employer'], [400], 'PUT')
    began = time.perf_counter()
    first = api(f'/matches/jobs/{job_id}/resumes/{cv_id}', {}, tokens['candidate'])
    first_ms = (time.perf_counter() - began) * 1000
    began = time.perf_counter()
    second = api(f'/matches/jobs/{job_id}/resumes/{cv_id}', {}, tokens['candidate'])
    cached_ms = (time.perf_counter() - began) * 1000
    check('candidate_scoring_finite', 0 <= first['data']['overallScore'] <= 100)
    check('persisted_exact_cache', second['cached'] and first['data'] == second['data'])
    ranked = api('/matches/jobs/' + job_id + '/ranking', {}, tokens['employer'])['data']
    check('employer_ranking_matches_candidate', any(r.get('data') == first['data'] for r in ranked))
    apps = api('/applications?jobId=' + job_id, token=tokens['employer'])['data']['applications']
    check('applications_filtered_by_job', bool(apps) and all(a['jobId'] == job_id for a in apps))
    app = next(a for a in apps if a['userId'] == fixtures['accounts']['candidate']['id'])
    check('employer_status_update', api('/applications/' + app['id'] + '/status', {'status': 'under_review', 'notes': 'Fictional human review; no automatic rejection.'}, tokens['employer'], 'PUT')['data']['status'] == 'under_review')
    # Change only the fictional JD, verify new hash, then restore its original content.
    try:
        api('/jobs/' + job_id, {'description': job['description'] + ' Fixture revision for invalidation check.'}, tokens['employer'], 'PUT')
        began = time.perf_counter()
        changed = api(f'/matches/jobs/{job_id}/resumes/{cv_id}', {}, tokens['candidate'])
        uncached_ms = (time.perf_counter() - began) * 1000
        check('jd_change_invalidates_result', changed['cached'] is False)
    finally:
        api('/jobs/' + job_id, {'description': job['description']}, tokens['employer'], 'PUT')
    boundary = 'invalid-product-fixture'
    body = (f'--{boundary}\r\nContent-Disposition: form-data; name="resume"; filename="malformed.pdf"\r\nContent-Type: application/pdf\r\n\r\nnot a PDF\r\n--{boundary}--\r\n').encode()
    malformed = api('/resumes/upload', body, tokens['candidate'], content_type='multipart/form-data; boundary=' + boundary)['data']
    try:
        denied('malformed_document_recovery', f"/matches/jobs/{job_id}/resumes/{malformed['id']}", {}, tokens['candidate'], [422])
    finally:
        api('/resumes/' + malformed['id'], token=tokens['candidate'], method='DELETE')
    subprocess.run(['bash', str(ROOT / 'scripts/product-demo.sh'), 'restart', 'application-service', 'user-service'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for attempt in range(30):
        try:
            after = api('/applications?jobId=' + job_id, token=tokens['employer'])['data']['applications']
            break
        except (OSError, ValueError):
            time.sleep(1)
    check('application_survives_safe_restart', any(a['id'] == app['id'] for a in after))
    check('saved_items_survive_safe_restart', api('/users/saved-items', token=tokens['candidate'])['data'] == saved)
    out = ROOT / 'ml-service/artifacts-e5/product-demo-v1'
    out.mkdir(parents=True, exist_ok=True)
    (out / 'api-results.json').write_text(json.dumps({'checks': checks, 'http_single_request_ms': {'first': first_ms, 'first_cached': first.get('cached', False), 'cached': cached_ms, 'jd_revision_uncached': uncached_ms}, 'scope': 'fictional local only; individual samples, no percentiles or release gate claim'}, indent=2) + '\n')
    print(json.dumps({'passed': len(checks), 'http_ms': {'first': first_ms, 'cached': cached_ms}}, indent=2))


if __name__ == '__main__':
    main()
