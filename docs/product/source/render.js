// Usage: node render.js <name> "<footer label>"  (run build.sh to build all four)
const path = require('path');
const fs = require('fs');
const { chromium } = require(path.join(__dirname, '../../../frontend/node_modules/playwright'));
const BUILD = path.join(__dirname, 'build');
(async () => {
  const [,, name, label] = process.argv;
  const logo = fs.readFileSync(path.join(BUILD, 'logo.b64'), 'utf8');
  const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
  const p = await b.newPage();
  await p.goto('file://' + path.join(BUILD, name + '.html'), { waitUntil: 'load' });
  await p.pdf({ path: path.join(BUILD, name + '.pdf'), format: 'A4', preferCSSPageSize: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: `<div style="font-family:Inter,sans-serif;font-size:7.5px;color:#7C8782;width:100%;padding:0 16mm;display:flex;justify-content:space-between"><span style="display:flex;align-items:center;gap:5px"><img src="data:image/png;base64,${logo}" style="height:11px">Folium · ${label} · v1.1 · December 2026</span></span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
  });
  await b.close();
})();
