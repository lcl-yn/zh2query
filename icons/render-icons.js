const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const dir = __dirname;
const svg = fs.readFileSync(path.join(dir, 'icon.svg'));

async function render(size, file) {
  await sharp(svg, { density: 384 })
    .resize(size, size)
    .png()
    .toFile(path.join(dir, file));
  console.log('wrote', file, size);
}

(async () => {
  await render(16, 'icon16.png');
  await render(48, 'icon48.png');
  await render(128, 'icon128.png');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
