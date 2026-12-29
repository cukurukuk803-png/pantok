#!/data/data/com.termux/files/usr/bin/sh
set -eu
cd "$(dirname "$0")"
if [ ! -d node_modules ]; then
  npm ci
fi
export PORT="${PORT:-3210}"
export PANTOK_BACKGROUND="${PANTOK_BACKGROUND:-0}"
printf "Pantok: http://127.0.0.1:%s\n" "$PORT"
exec npm start
