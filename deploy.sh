#!/usr/bin/env bash
# Push site/ to jester. Run from a checkout: ./deploy.sh
# One-time setup on jester is in README.md. Override the target with DEPLOY_HOST=user@host.
set -euo pipefail
cd "$(dirname "$0")"
HOST="${DEPLOY_HOST:-foodbark@192.168.8.202}"
DEST=/var/www/menu-benkyo

node tools/build-themes.mjs
rsync -rlv --delete site/ "$HOST:$DEST/"
echo "deployed to http://menubenkyo.beckwithhaus (also http://menubenkyo.bwh and http://192.168.8.202:8090)"
