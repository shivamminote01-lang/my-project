#!/data/data/com.termux/files/usr/bin/sh
set -e

echo "=== AI Mega Movie Studio — Termux Compatibility Check ==="
echo "Node:   $(node -v 2>/dev/null || echo 'MISSING')"
echo "NPM:    $(npm -v 2>/dev/null || echo 'MISSING')"
if command -v ffmpeg >/dev/null 2>&1; then
  echo "FFmpeg: AVAILABLE ($(ffmpeg -version | head -n 1))"
else
  echo "FFmpeg: MISSING (Install via: pkg install ffmpeg)"
fi

node --test test/all18SectionsIntegration.test.js
echo "Termux integration check completed."
