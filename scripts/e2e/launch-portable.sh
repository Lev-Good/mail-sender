#!/usr/bin/env bash
# Launch a portable build for UI tests WITHOUT data-dir / WebView-dir overrides,
# so the app must detect portable.flag and keep everything in Data beside the exe.
set -e
EXE="$1"; SMTP_PORT="${2:-2526}"
export MAILSENDER_SMTP_HOST=127.0.0.1
export MAILSENDER_SMTP_PORT="$SMTP_PORT"
export MAILSENDER_SMTP_SECURITY=none
export WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=9334 --remote-allow-origins=*"
export MAILSENDER_DEVTOOLS=1
unset MAILSENDER_DATA_DIR MAILSENDER_WEBVIEW_DIR MAILSENDER_PORTABLE
cd "$(dirname "$EXE")"
exec "$EXE"
