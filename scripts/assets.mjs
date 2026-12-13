import sharp from 'sharp';
import { access, mkdir } from 'node:fs/promises';

for (const [file, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['icon-maskable.png', 512], ['apple-touch-icon.png', 180]]) {
  await sharp('public/icon.svg').resize(size, size).png().toFile(`public/${file}`);
}
try {
  await access('ios/App/App/Assets.xcassets/AppIcon.appiconset');
  await sharp('public/icon.svg').resize(1024, 1024).flatten({ background: '#e7eddf' }).png().toFile('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
} catch (e) { if (e.code !== 'ENOENT') throw e; }
try {
  await access('android/app/src/main/res');
  for (const [density, size] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) {
    const directory = `android/app/src/main/res/mipmap-${density}`;
    await mkdir(directory, { recursive: true });
    for (const name of ['ic_launcher', 'ic_launcher_round', 'ic_launcher_foreground']) {
      await sharp('public/icon.svg').resize(name === 'ic_launcher_foreground' ? size * 2 : size).png().toFile(`${directory}/${name}.png`);
    }
  }
} catch (e) { if (e.code !== 'ENOENT') throw e; }
console.log('Generated BabySteps PWA and available native icons.');
