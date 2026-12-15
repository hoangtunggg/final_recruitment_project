#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
task_env=.env.product-demo.local
if [ ! -f "$task_env" ]; then
  umask 077
  python3 - <<'PY' > "$task_env"
import secrets
for key in ['JWT_SECRET','INTERNAL_SERVICE_TOKEN','POSTGRES_ADMIN_PASSWORD','S3_SECRET_KEY']+[f'{s}_DB_PASSWORD' for s in ['IDENTITY','USER','COMPANY','JOB','RESUME','APPLICATION','MATCHING','NOTIFICATION','INTERVIEW']]:
    print(key+'='+secrets.token_hex(24))
print('S3_ACCESS_KEY=fictional-local-demo')
print('ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173')
print('CVJD_MATCHING_ENABLED=false')
PY
fi
case "${1:-start}" in
  start)
    python3 scripts/verify-product-invariants.py > /dev/null
    if ! docker image inspect job-portal-matching-e5:requirement-v2 > /dev/null 2>&1; then
      docker build -t job-portal-matching-e5:requirement-v2 -f microservices/matching-service/Dockerfile .
    fi
    docker compose --env-file "$task_env" -f compose.product-demo.yaml up --build -d
    python3 scripts/seed-product-demo.py
    ;;
  stop) docker compose --env-file "$task_env" -f compose.product-demo.yaml stop ;;
  *) docker compose --env-file "$task_env" -f compose.product-demo.yaml "$@" ;;
esac
