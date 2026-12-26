// Assembles mobile/www from the unmodified upstream website and build output.
import { build } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const mobileDir = path.resolve (path.dirname (fileURLToPath (import.meta.url)), '..');
const rootDir = path.dirname (mobileDir);
const outDir = path.join (mobileDir, 'www');

// The engine loads these from a CDN. "url" is what the bundle contains, "files" is what replaces it.
const libraries = [
    { name : 'occt-import-js', license : 'LGPL-2.1', source : 'https://github.com/kovacsv/occt-import-js', dir : 'dist', url : '', files : ['occt-import-js.js', 'occt-import-js.wasm', 'occt-import-js-worker.js'], licenses : ['dist/license.occt-import-js.txt', 'dist/license.occt.txt'] },
    { name : 'rhino3dm', license : 'MIT', source : 'https://github.com/mcneel/rhino3dm', dir : '', url : 'rhino3dm.min.js', files : ['rhino3dm.min.js', 'rhino3dm.wasm'] },
    { name : 'web-ifc', license : 'MPL-2.0', source : 'https://github.com/ThatOpen/engine_web-ifc', dir : '', url : 'web-ifc-api-iife.js', files : ['web-ifc-api-iife.js', 'web-ifc.wasm'] },
    { name : 'draco3d', license : 'Apache-2.0', source : 'https://github.com/google/draco', dir : '', url : 'draco_decoder_nodejs.min.js', local : 'draco_decoder_nodejs.js', files : ['draco_decoder_nodejs.js', 'draco_decoder.wasm'] }
];

function ReplaceOnce (text, search, replacement)
{
    if (text.split (search).length !== 2) {
        throw new Error ('Expected exactly one occurrence of: ' + search);
    }
    return text.replace (search, () => replacement);
}

function ReplaceBlock (html, name, content)
{
    const start = '<!-- ' + name + ' start -->';
    const end = '<!-- ' + name + ' end -->';
    const startIndex = html.indexOf (start);
    const endIndex = html.indexOf (end);
    if (startIndex === -1 || endIndex < startIndex) {
        throw new Error ('Missing block in index.html: ' + name);
    }
    return html.substring (0, startIndex) + content + html.substring (endIndex + end.length);
}

async function BundleLibraries (script)
{
    for (const library of libraries) {
        const packageDir = path.join (mobileDir, 'node_modules', library.name);
        const { version } = JSON.parse (await readFile (path.join (packageDir, 'package.json'), 'utf8'));
        const cdnUrl = 'https://cdn.jsdelivr.net/npm/' + library.name + '@' + version + '/' + (library.dir ? library.dir + '/' : '') + library.url;
        const localUrl = 'libs/' + library.name + '/' + (library.local ?? library.url);
        // Absolute, because the OCCT worker runs from a blob url.
        script = ReplaceOnce (script, '"' + cdnUrl + '"', 'new URL("' + localUrl + '",document.baseURI).href');
        library.version = version;

        const targetDir = path.join (outDir, 'libs', library.name);
        await mkdir (targetDir, { recursive : true });
        for (const file of library.files) {
            await cp (path.join (packageDir, library.dir, file), path.join (targetDir, file));
        }
    }
    if (/cdn\.jsdelivr\.net/u.test (script)) {
        throw new Error ('The bundle still references a CDN. Add the library to build-web.mjs.');
    }
    return script;
}

async function CreateLicensesPage ()
{
    const Escape = (text) => text.replaceAll ('&', '&amp;').replaceAll ('<', '&lt;');
    const Read = (...parts) => readFile (path.join (...parts), 'utf8');
    const sections = [['Online 3D Viewer (MIT)', 'https://github.com/kovacsv/Online3DViewer', await Read (rootDir, 'LICENSE.md')]];
    for (const [name, source] of [
        ['three', 'https://github.com/mrdoob/three.js'],
        ['@simonwep/pickr', 'https://github.com/Simonwep/pickr'],
        ['fflate', 'https://github.com/101arrowz/fflate']
    ]) {
        sections.push ([name + ' (MIT)', source, await Read (rootDir, 'node_modules', name, 'LICENSE')]);
    }
    for (const library of libraries) {
        const texts = library.licenses ?
            await Promise.all (library.licenses.map ((file) => Read (mobileDir, 'node_modules', library.name, file))) :
            [await Read (mobileDir, 'licenses', library.name + '.txt')];
        sections.push ([library.name + ' ' + library.version + ' (' + library.license + ')', library.source, texts.join ('\n\n')]);
    }
    sections.push (['Capacitor (MIT)', 'https://github.com/ionic-team/capacitor', await Read (mobileDir, 'node_modules', '@capacitor', 'ios', 'LICENSE')]);
    sections.push (['Quicksand (OFL-1.1)', 'https://github.com/andrew-paglinawan/QuicksandFamily', await Read (rootDir, 'website', 'info', 'css', 'Quicksand', 'OFL.txt')]);

    const body = sections.map (([title, source, text]) =>
        '<details><summary>' + Escape (title) + '</summary><p>' + source + '</p><pre>' + Escape (text) + '</pre></details>'
    ).join ('\n');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Open-source licenses</title>
<style>
body { color: #fafafa; background: #2a2b2e; font: 16px Helvetica, sans-serif; margin: 16px; }
a { color: #c9e5f8; display: inline-block; padding: 12px 0; }
summary { padding: 12px 0; }
pre { font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
</head>
<body>
<a href="index.html">Back to the viewer</a>
<h1>Open-source licenses</h1>
${body}
</body>
</html>
`;
}

await rm (outDir, { recursive : true, force : true });
await mkdir (outDir, { recursive : true });
await cp (path.join (rootDir, 'website', 'assets'), path.join (outDir, 'assets'), { recursive : true });
await cp (path.join (rootDir, 'build', 'website'), path.join (outDir, 'o3dv'), { recursive : true });

const bundlePath = path.join (outDir, 'o3dv', 'o3dv.website.min.js');
await writeFile (bundlePath, await BundleLibraries (await readFile (bundlePath, 'utf8')));

await build ({
    entryPoints : [path.join (mobileDir, 'src', 'mobile.js')],
    outfile : path.join (outDir, 'mobile', 'mobile.js'),
    bundle : true,
    minify : true,
    target : ['safari16', 'chrome100']
});

let html = await readFile (path.join (rootDir, 'website', 'index.html'), 'utf8');
html = ReplaceOnce (html, 'content="width=device-width, user-scalable=no"', 'content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"');
html = ReplaceOnce (html, '    <link rel="canonical" href="https://3dviewer.net">\n', '');
html = ReplaceBlock (html, 'website',
    '<link rel="stylesheet" type="text/css" href="o3dv/o3dv.website.min.css">\n' +
    '    <link rel="stylesheet" type="text/css" href="mobile/mobile.css">\n' +
    '    <script type="text/javascript" src="o3dv/o3dv.website.min.js"></script>'
);
// Replaces the analytics hook. The app has no telemetry.
html = ReplaceBlock (html, 'website analytics', '<script type="text/javascript" src="mobile/mobile.js"></script>');
html = ReplaceBlock (html, 'intro footer', '<a class="mobile_licenses" href="licenses.html">Open-source licenses</a>');
await writeFile (path.join (outDir, 'index.html'), html);
await writeFile (path.join (outDir, 'licenses.html'), await CreateLicensesPage ());

console.log ('Created ' + path.relative (process.cwd (), outDir));
