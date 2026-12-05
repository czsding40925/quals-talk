#!/bin/sh
# Offline talk: run from this folder, open http://localhost:8000 (ES modules + fetch need http, not file://).
# Keys: → / PageDown / space = next step, ← / PageUp = back, F = fullscreen. Print (Chrome, landscape) = PDF backup.
cd "$(dirname "$0")" && python3 -m http.server 8000 --bind 127.0.0.1
