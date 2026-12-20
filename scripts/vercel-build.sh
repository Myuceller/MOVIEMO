#!/bin/sh
set -eu

# Run before Next.js builds, while Vercel can supply the actual production secrets.
case "${VERCEL_ENV:-}" in
  production)
    node apps/web/scripts/check-deployment-env.mjs
    TSX_TSCONFIG_PATH=apps/web/tsconfig.json \
      node --conditions=react-server --import tsx apps/web/scripts/db.ts check-deployment
    ;;
  preview|development)
    # Preview builds must not need production DB access.
    ;;
  *)
    echo "Cannot determine the Vercel environment. Check VERCEL_ENV." >&2
    exit 1
    ;;
esac

exec npm run build
