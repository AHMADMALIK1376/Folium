#!/usr/bin/env bash
# Rebuilds the four product PDFs into docs/product/.
# Needs: Python 3 with Pillow, the frontend's node_modules (Playwright), the Inter font installed.
# Set CHROME_PATH to use an installed Chrome instead of Playwright's Chromium.
set -euo pipefail
cd "$(dirname "$0")"
for n in prd fe flow dev; do python3 "$n.py"; done
node render.js prd  'Product Requirements Document'
node render.js fe   'Frontend Specification'
node render.js flow 'Screen Flow, Backend &amp; Database Plan'
node render.js dev  'Development Plan'
cp build/prd.pdf  ../Folium_Product_Requirements_Document.pdf
cp build/fe.pdf   ../Folium_Frontend_Specification.pdf
cp build/flow.pdf ../Folium_Screen_Flow_Backend_and_Database_Plan.pdf
cp build/dev.pdf  ../Folium_Development_Plan.pdf
echo "Built the four PDFs in docs/product/"
