#!/usr/bin/env bash
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT/server"
echo "YCFS Replica · FastAPI backend"
echo "Workdir: $(pwd)"
echo "Default: http://127.0.0.1:8000/ (serves web/dist if built)"
echo "Magpie: ${MAGPIE_BASE_URL:-http://127.0.0.1:3425/v1}"
if [ ! -f data/app.db ]; then
  echo "First run: database and seed data will be created automatically."
fi
python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000
