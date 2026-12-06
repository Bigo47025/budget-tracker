// Renders assets/icon.svg to the PNG icons used by the PWA manifest (needs puppeteer-core and Chrome).
const puppeteer = require("puppeteer-core");
const fs = require("fs"), path = require("path");
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox"] });
  const svg = fs.readFileSync(path.join(__dirname, "../assets/img/icon.svg"), "utf8");
  for (const n of [192, 512]) {
    const p = await b.newPage();
    await p.setViewport({ width: n, height: n });
    await p.setContent(`<body style="margin:0;background:#0d9488"><div style="width:${n}px;height:${n}px">${svg.replace("<svg ", `<svg width="${n}" height="${n}" `)}</div></body>`);
    await p.screenshot({ path: path.join(__dirname, `../assets/icon-${n}.png`) });
  }
  await b.close();
})();
