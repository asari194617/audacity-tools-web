#!/bin/sh
set -eu

npm ci
npm test
exec npx --yes cf@1.4.0 deploy --prebuilt "$@"
