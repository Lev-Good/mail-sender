#!/usr/bin/env bash
# Launch the debug build for UI tests. Usage: launch-debug.sh <exe> <data-dir> <webview-dir> [smtp-port]
set -e
EXE="$1"; DATA="$2"; WV="$3"; SMTP_PORT="${4:-2526}"
export MAILSENDER_DATA_DIR="$DATA"
export MAILSENDER_WEBVIEW_DIR="$WV"
export MAILSENDER_SMTP_HOST=127.0.0.1
export MAILSENDER_SMTP_PORT="$SMTP_PORT"
export MAILSENDER_SMTP_SECURITY=none
export WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9334 --remote-allow-origins=*"
export MAILSENDER_DEVTOOLS=1
cd "$(dirname "$EXE")"
exec "$EXE"
