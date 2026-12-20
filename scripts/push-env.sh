#!/bin/sh
# Copies the app's settings from .env.local into the Vercel project's
# production environment. Values are piped straight to Vercel and never printed.
# APP_URL is set to the live address instead of the localhost one.
set -eu
cd "$(dirname "$0")/.."
LIVE_URL="https://clip-to-hevy.vercel.app"
VERCEL_CLI_VERSION="69.5.1"

get() { sed -n "s/^$1=//p" .env.local | head -n 1; }

for name in HEVY_CLIENT_ID HEVY_CLIENT_SECRET ANTHROPIC_API_KEY SESSION_SECRET APP_URL; do
  if [ "$name" = "APP_URL" ]; then value="$LIVE_URL"; else value="$(get "$name")"; fi
  if [ -z "$value" ]; then echo "MISSING in .env.local: $name" >&2; exit 1; fi
  npx --yes vercel@$VERCEL_CLI_VERSION env rm "$name" production --yes >/dev/null 2>&1 || true
  printf '%s' "$value" | npx --yes vercel@$VERCEL_CLI_VERSION env add "$name" production >/dev/null
  echo "set $name"
done
echo "All five settings are in Vercel (production)."
