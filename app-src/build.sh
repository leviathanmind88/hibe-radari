#!/bin/sh
# Paneli tek dosyaya derler (supabase-js dahil). Gerekli: node + npm.
set -e
cd "$(dirname "$0")"
[ -d node_modules/@supabase/supabase-js ] || npm install --no-save @supabase/supabase-js@2.120.0 esbuild@0.28.2
npx esbuild main.js --bundle --format=esm --minify --target=es2020 --outfile=../docs/js/app.js
