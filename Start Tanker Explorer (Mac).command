#!/bin/bash
cd "$(dirname "$0")"

if command -v python3 >/dev/null 2>&1; then
  (sleep 1 && open "http://localhost:8000/fuel-tanker-explorer.html") &
  python3 -m http.server 8000
else
  echo "Python was not found on this Mac, so opening the file directly instead..."
  open "fuel-tanker-explorer.html"
fi
