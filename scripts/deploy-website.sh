#!/bin/sh
set -eu

if [ -f worker.mjs ]; then
  npm ci
  npm run build
  set -- --prebuilt "$@"
else
  site_output=$(node scripts/build-website.mjs)
  set -- "$site_output" "$@"
fi

exec npx --yes cf@1.4.0 deploy "$@"
