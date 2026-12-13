#!/data/data/com.termux/files/usr/bin/sh
set -e

echo "=== AI Mega Movie Studio — Termux Setup (INSTALL.sh) ==="

if command -v pkg >/dev/null 2>&1; then
  pkg update -y
  pkg install -y nodejs ffmpeg unzip
fi

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  cp .env.example .env
  echo "Created .env from .env.example"
fi

mkdir -p data exports

if [ -f "package.json" ]; then
  npm install
fi

if [ -f "termux-check.sh" ]; then
  sh termux-check.sh || true
fi

echo "Setup complete. Start with: npm run termux:start"
