// Assa a faixa tricolor da passagem pelo vidro em uma textura só. Uso: node studio/faixa.mjs
import { chromium } from '@playwright/test';
import sharp from 'sharp';
const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 480, height: 1180 } });
await p.setContent(`<body style="margin:0;background:transparent"><i style="position:absolute;inset:0;filter:blur(5px);background:linear-gradient(90deg,transparent,rgb(255 246 230/.34) 18%,transparent 30%),repeating-linear-gradient(128deg,rgb(32 63 96/.92) 0 58px,rgb(247 243 235/.9) 58px 88px,rgb(164 44 50/.92) 88px 146px,rgb(247 243 235/.9) 146px 176px);-webkit-mask-image:linear-gradient(90deg,transparent 2%,#000 28% 58%,transparent 98%)"></i>`);
const png = await p.screenshot({ omitBackground: true }); await b.close(); const o = await sharp(png).resize({ width: 320 }).webp({ quality: 70, alphaQuality: 80 }).toFile('public/cena/faixa.webp'); console.log(o.width, o.height, o.size);