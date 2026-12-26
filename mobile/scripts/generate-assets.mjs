// Creates the app icons and splash images from the upstream logo. The results are committed.
import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const mobileDir = path.resolve (path.dirname (fileURLToPath (import.meta.url)), '..');
const background = '#2a2b2e';
const svg = (await readFile (path.join (mobileDir, '..', 'website', 'assets', 'images', '3dviewer_net_logo.svg'), 'utf8'))
    .replace ('style="stroke:var(--ov_logo_border_color);" stroke="#000"', 'stroke="' + background + '"');

async function Create (file, size, logoSize, transparent = false)
{
    const logo = await sharp (Buffer.from (svg), { density : 72 * logoSize / 60 }).resize (logoSize, logoSize).toBuffer ();
    let image = sharp ({ create : { width : size, height : size, channels : 4, background : transparent ? '#00000000' : background } })
        .composite ([{ input : logo, gravity : 'centre' }]);
    if (!transparent) {
        image = image.flatten ({ background }).removeAlpha ();
    }
    await mkdir (path.dirname (file), { recursive : true });
    await image.png ({ compressionLevel : 9 }).toFile (file);
}

const iosAssets = path.join (mobileDir, 'ios', 'App', 'App', 'Assets.xcassets');
await Create (path.join (iosAssets, 'AppIcon.appiconset', 'AppIcon-512@2x.png'), 1024, 760);
for (const suffix of ['', '-1', '-2']) {
    await Create (path.join (iosAssets, 'Splash.imageset', 'splash-2732x2732' + suffix + '.png'), 2732, 600);
}

// Adaptive icon foreground: 108dp canvas, the logo stays inside the 66dp safe zone.
const androidRes = path.join (mobileDir, 'android', 'app', 'src', 'main', 'res');
for (const [density, scale] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    const dir = path.join (androidRes, 'mipmap-' + density);
    await rm (dir, { recursive : true, force : true });
    await Create (path.join (dir, 'ic_launcher_foreground.png'), 108 * scale, 60 * scale, true);
}
