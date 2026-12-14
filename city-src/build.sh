#!/bin/sh
# Şehir modülünü tek dosyaya derler (three.js dahil). Gerekli: node + npm.
# Kullanım: sh city-src/build.sh
set -e
cd "$(dirname "$0")"
[ -d node_modules/three ] || npm install --no-save three@0.187.0 esbuild@0.28.2
npx esbuild city.js --bundle --format=esm --minify --target=es2020 --outfile=../docs/js/city.min.js
