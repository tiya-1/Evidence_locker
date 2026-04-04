#!/usr/bin/env bash
set -u

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
RAG_DIR="$ROOT_DIR/RAG"
RAG_VENV_PY="$RAG_DIR/venv/bin/python"

BACKEND_HEALTH_URL="http://localhost:5000/api/health"
RAG_HEALTH_URL="http://localhost:8000/api/health"
FRONTEND_URL="http://localhost:5000/frontend/pages/dashboard/lawyer-dashboard.html"

print_header() {
  echo
  echo "==============================================================="
  echo "  LEGAL-LINK FULL STACK STARTUP (LINUX)"
  echo "==============================================================="
  echo
}

fail() {
  echo
  echo "Startup failed."
  exit 1
}

command_exists() {
  command -v "$1" >/dev/null 2>&1
}

is_healthy() {
  local url="$1"
  curl -fsS "$url" >/dev/null 2>&1
}

wait_for_health() {
  local url="$1"
  local attempts="$2"

  for ((i=1; i<=attempts; i++)); do
    if is_healthy "$url"; then
      return 0
    fi
    sleep 1
  done

  return 1
}

start_backend() {
  echo "[*] Starting backend..."
  (
    cd "$BACKEND_DIR" || exit 1
    nohup npm start > "$ROOT_DIR/backend.start.log" 2>&1 &
  )
}

start_rag() {
  echo "[*] Starting RAG API..."
  (
    cd "$RAG_DIR" || exit 1
    nohup env API_WORKERS=1 "$RAG_VENV_PY" main.py api > "$ROOT_DIR/rag.start.log" 2>&1 &
  )
}

open_frontend() {
  echo "[6/6] Launching frontend..."
  if command_exists xdg-open; then
    xdg-open "$FRONTEND_URL" >/dev/null 2>&1 || true
  elif command_exists open; then
    open "$FRONTEND_URL" >/dev/null 2>&1 || true
  else
    echo "[WARN] Could not auto-open browser. Open this URL manually:"
    echo "       $FRONTEND_URL"
  fi
}

print_header

if ! command_exists node; then
  echo "[ERROR] Node.js not found. Install Node.js and re-run this script."
  fail
fi

if ! command_exists npm; then
  echo "[ERROR] npm not found. Install npm and re-run this script."
  fail
fi

if command_exists python3; then
  PY_CMD="python3"
elif command_exists python; then
  PY_CMD="python"
else
  echo "[ERROR] Python not found. Install Python 3 and re-run this script."
  fail
fi

if ! command_exists curl; then
  echo "[ERROR] curl not found. Install curl and re-run this script."
  fail
fi

echo "[1/6] Ensuring backend dependencies..."
if [[ ! -d "$BACKEND_DIR/node_modules" ]]; then
  (
    cd "$BACKEND_DIR" || exit 1
    npm install
  ) || {
    echo "[ERROR] Backend npm install failed."
    fail
  }
else
  echo "[OK] Backend node_modules already present."
fi
echo

echo "[2/6] Ensuring RAG virtual environment..."
if [[ ! -x "$RAG_VENV_PY" ]]; then
  (
    cd "$RAG_DIR" || exit 1
    "$PY_CMD" -m venv venv
  ) || {
    echo "[ERROR] Failed to create RAG virtual environment."
    fail
  }
  echo "[OK] Created RAG venv."
else
  echo "[OK] RAG venv already present."
fi
echo

echo "[3/6] Installing/updating RAG Python requirements..."
if [[ ! -f "$RAG_DIR/requirements.txt" ]]; then
  echo "[ERROR] requirements.txt not found in RAG directory."
  fail
fi

"$RAG_VENV_PY" -m pip install --upgrade pip >/dev/null 2>&1 || true
"$RAG_VENV_PY" -m pip install -r "$RAG_DIR/requirements.txt" || {
  echo "[ERROR] Failed to install RAG requirements."
  fail
}
echo "[OK] RAG requirements installed."
echo

echo "[4/6] Ensuring backend server on port 5000..."
if is_healthy "$BACKEND_HEALTH_URL"; then
  echo "[OK] Backend already running."
else
  start_backend
fi

if wait_for_health "$BACKEND_HEALTH_URL" 20; then
  echo "[OK] Backend is healthy."
else
  echo "[WARN] Backend did not become healthy in time."
fi
echo

echo "[5/6] Ensuring RAG API server on port 8000..."
if is_healthy "$RAG_HEALTH_URL"; then
  echo "[OK] RAG API already running."
else
  start_rag
fi

if wait_for_health "$RAG_HEALTH_URL" 25; then
  echo "[OK] RAG API is healthy."
else
  echo "[WARN] RAG API did not become healthy in time."
fi
echo

open_frontend

echo
echo "==============================================================="
echo "  STARTUP COMPLETE"
echo "==============================================================="
echo "Backend : $BACKEND_HEALTH_URL"
echo "RAG API : $RAG_HEALTH_URL"
echo "Frontend: $FRONTEND_URL"
echo

exit 0
