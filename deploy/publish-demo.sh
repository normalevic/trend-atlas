#!/bin/sh
set -eu

if [ "${SSH_ORIGINAL_COMMAND:-}" != publish-demo ]; then
  echo 'Only publish-demo is allowed.' >&2
  exit 1
fi

site=/var/www/html/trend-atlas
page=$(mktemp "$site/.index.XXXXXXXX")
trap 'rm -f -- "$page"' EXIT
trap 'exit 1' HUP INT TERM

head -c 4194305 > "$page"
if [ "$(wc -c < "$page")" -gt 4194304 ] ||
    ! grep -Fq '"preview":true' "$page" ||
    ! tail -n 1 "$page" | grep -Eq '^<!-- deployed-commit: [a-f0-9]{40} -->$'; then
  echo 'Invalid Trend Atlas demo artifact.' >&2
  exit 1
fi

chmod 0644 "$page"
mv -fT -- "$page" "$site/index.html"
