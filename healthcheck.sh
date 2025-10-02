#!/usr/bin/env bash
set -e

echo "=== System & Tooling ==="
echo -n "macOS: "; sw_vers -productVersion
command -v brew >/dev/null && brew -v | head -n1 || echo "Homebrew: NOT FOUND"
command -v node >/dev/null && node -v || echo "Node: NOT FOUND"
command -v npm  >/dev/null && npm -v  || echo "npm: NOT FOUND"
command -v git  >/dev/null && git --version || echo "git: NOT FOUND"
xcode-select -p >/dev/null 2>&1 && echo "Xcode CLT: installed" || echo "Xcode CLT: NOT INSTALLED (run: xcode-select --install)"

echo -e "\n=== Project ==="
PROJECT="$HOME/Desktop/sdr-copilot"
if [ -d "$PROJECT" ]; then
  echo "Project folder: $PROJECT"
  ls -1 "$PROJECT" | sed 's/^/ - /'
else
  echo "Project folder missing at $PROJECT (move/clone it there or cd to the correct path)"
fi

echo -e "\n=== Node Modules ==="
if [ -f "$PROJECT/package.json" ]; then
  echo "package.json present"
  if [ -d "$PROJECT/node_modules" ]; then
    echo "node_modules present"
  else
    echo "node_modules missing (run: cd \"$PROJECT\" && npm install)"
  fi
fi

echo -e "\n=== .env ==="
if [ -f "$PROJECT/.env" ]; then
  echo ".env exists"
  KEY_LINE=$(grep -E '^OPENAI_API_KEY=' "$PROJECT/.env" || true)
  if [ -n "$KEY_LINE" ]; then
    KEY="${KEY_LINE#OPENAI_API_KEY=}"
    if [ -n "$KEY" ]; then
      echo "OPENAI_API_KEY: set (starts with: ${KEY:0:7}******)"
    else
      echo "OPENAI_API_KEY: EMPTY"
    fi
  else
    echo "OPENAI_API_KEY: NOT FOUND in .env"
  fi
else
  echo ".env missing (create $PROJECT/.env with OPENAI_API_KEY=sk-...)"
fi

echo -e "\n=== Server Files ==="
for f in server.cjs server.js; do
  [ -f "$PROJECT/$f" ] && echo "Found $f" || true
done
[ -f "$PROJECT/server.cjs" ] || echo "server.cjs not found (use server.cjs from our last message)"

echo -e "\n=== Port 8787 Check ==="
lsof -i :8787 >/dev/null 2>&1 && echo "Port 8787: IN USE (some server likely running)" || echo "Port 8787: FREE"

echo -e "\n=== GitHub CLI (optional) ==="
command -v gh >/dev/null && gh --version | head -n1 || echo "gh: NOT INSTALLED (optional)"

echo -e "\nDone."
