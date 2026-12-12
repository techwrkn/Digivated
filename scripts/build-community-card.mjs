// Regenerate with node scripts/build-community-card.mjs after changing the landscape.
import sharp from 'sharp';
import {readFile,writeFile} from 'node:fs/promises';
const asset = path => new URL('../public/'+path,import.meta.url);
const artwork = await readFile(asset('community-valley.svg'),'utf8');
const logo = (await readFile(asset('digivated-daylight-mark.png'))).toString('base64');
const canvas = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630">
<rect width="1200" height="630" fill="#fff5df"/>
<defs><linearGradient id="haze" x2="1" y2="0"><stop offset=".34" stop-color="white" stop-opacity="0"/><stop offset=".60" stop-color="white"/></linearGradient>
<mask id="horizon"><rect width="1200" height="630" fill="url(#haze)"/></mask></defs>
<g mask="url(#horizon)">${artwork.replace('<svg ', '<svg width="1674" height="630" x="-242" y="0" ')}</g>
<image x="69" y="75" width="64" height="64" xlink:href="data:image/png;base64,${logo}"/>
<g fill="#171b1b" font-family="Inter,Arial,sans-serif" font-weight="bold">
<text x="146" y="122" font-size="43" letter-spacing="-1.8">Digivated</text>
<text x="64" y="270" font-size="96" letter-spacing="-5">Community</text>
<text x="72" y="340" font-weight="normal" font-size="34">Meet the people behind</text>
<text x="72" y="384" font-weight="normal" font-size="34">the products.</text>
</g></svg>`;
await writeFile(asset('share/community.png'),await sharp(Buffer.from(canvas)).png({compressionLevel:9}).toBuffer());
