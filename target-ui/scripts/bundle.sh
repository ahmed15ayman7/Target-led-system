#!/bin/bash
# Single-file build for pasting into an artifact. html-inline can't fetch Google Fonts, so the font <link> is stripped, then re-added.
set -e; cd "$(dirname "$0")/.."
cp index.html /tmp/index.src.html
python3 - <<'P'
import re; s=open('index.html').read(); open('index.html','w').write(re.sub(r'\s*<link[^>]*fonts[^>]*>','',s))
P
trap 'cp /tmp/index.src.html index.html' EXIT
rm -rf dist; npx parcel build index.html --no-source-maps --dist-dir dist >/dev/null
npx html-inline dist/index.html > bundle.html
python3 - <<'P'
s=open('bundle.html').read(); h=open('/tmp/index.src.html').read()
import re; links=''.join(re.findall(r'<link[^>]*(?:preconnect|fonts)[^>]*>',h))
open('bundle.html','w').write(s.replace('</head>',links+'</head>',1))
P
