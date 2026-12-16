#!/bin/sh
set -eu

if [ "${SSH_ORIGINAL_COMMAND:-}" != publish-demo ]; then
  echo 'Only publish-demo is allowed.' >&2
  exit 1
fi

site=/var/www/html/trend-atlas
page=$(mktemp "$site/.index.XXXXXXXX")
assets='manifest.json apple-touch-icon.png icon-192.png icon-512.png'
cleanup() {
  rm -f -- "$page"
  for file in $assets; do rm -f -- "$page.$file"; done
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

head -c 4194305 > "$page"
if [ "$(wc -c < "$page")" -gt 4194304 ] ||
    ! grep -Fq '"preview":true' "$page" ||
    ! tail -n 1 "$page" | grep -Eq '^<!-- deployed-commit: [a-f0-9]{40} -->$'; then
  echo 'Invalid Trend Atlas demo artifact.' >&2
  exit 1
fi

if grep -q '^<!-- pwa ' "$page"; then
  for file in $assets; do
    encoded=$(awk -v file="$file" '$1 == "<!--" && $2 == "pwa" && $3 == file && $5 == "-->" { print $4 }' "$page")
    printf '%s' "$encoded" | base64 -d > "$page.$file"
    if [ ! -s "$page.$file" ]; then
      echo "Missing or empty install asset: $file" >&2
      exit 1
    fi
    chmod 0644 "$page.$file"
  done
  for file in $assets; do mv -fT -- "$page.$file" "$site/$file"; done
fi

chmod 0644 "$page"
mv -fT -- "$page" "$site/index.html"
