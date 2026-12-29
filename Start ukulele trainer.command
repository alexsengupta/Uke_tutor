#!/bin/zsh
# Double-click to run the ukulele trainer on this Mac, with the Songs tab.
cd "$(dirname "$0")"
(sleep 1; open "http://localhost:8137/") &
exec python3 serve.py
