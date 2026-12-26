// Runs the assembled app in Chromium with the network blocked and mocked native plugins.
// Needs a Chromium binary: CHROMIUM_PATH=/path/to/chrome npm run test:browser
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const mobileDir = path.resolve (path.dirname (fileURLToPath (import.meta.url)), '..');
const rootDir = path.dirname (mobileDir);
const outDir = path.join (mobileDir, 'test-output');
const mimeTypes = { html : 'text/html', js : 'text/javascript', css : 'text/css', svg : 'image/svg+xml', wasm : 'application/wasm', jpg : 'image/jpeg', png : 'image/png' };
const externalRequests = [];

async function OpenPage (browser, webDir, platform, viewport)
{
    const context = await browser.newContext ({ viewport, hasTouch : true, isMobile : true, deviceScaleFactor : 2 });
    await context.route ('**/*', async (route) => {
        const url = new URL (route.request ().url ());
        if (url.host !== 'localhost') {
            externalRequests.push (url.href);
            return route.abort ();
        }
        let file = path.join (webDir, decodeURIComponent (url.pathname));
        if (url.pathname.startsWith ('/_capacitor_content_/')) {
            file = path.join (rootDir, 'website/assets/models/utah_teapot.stl');
        } else if (url.pathname.startsWith ('/draco/')) {
            file = path.join (rootDir, 'test/testfiles/gltf/Box/glTF-Draco', path.basename (url.pathname));
        }
        try {
            await route.fulfill ({ body : await readFile (file), contentType : mimeTypes[path.extname (file).substring (1)] ?? 'application/octet-stream' });
        } catch {
            await route.fulfill ({ status : 404 });
        }
    });
    const page = await context.newPage ();
    page.errors = [];
    page.messages = [];
    page.on ('console', (message) => page.messages.push (message.text ()));
    page.on ('pageerror', (error) => page.errors.push (String (error)));
    await page.addInitScript ((platform) => {
        // Mock of the bridge that Capacitor injects into native web views.
        window.calls = [];
        window.launchUrl = window.launchUrl ?? null;
        const methods = { App : ['getLaunchUrl', 'minimizeApp'], Filesystem : ['writeFile', 'deleteFile'], Share : ['share'] };
        window.Capacitor = {
            PluginHeaders : Object.entries (methods).map (([name, names]) => ({
                name,
                methods : [...names.map ((method) => ({ name : method, rtype : 'promise' })), { name : 'addListener', rtype : 'callback' }, { name : 'removeListener' }]
            })),
            convertFileSrc : (url) => url.replace ('content:/', 'https://localhost/_capacitor_content_'),
            nativePromise : async (plugin, method, options) => {
                window.calls.push ({ plugin, method, options });
                return method === 'writeFile' ? { uri : 'file:///cache/' + options.path } : {};
            },
            nativeCallback : (plugin, method, options, callback) => {
                window.listeners = { ...window.listeners, [options.eventName] : callback };
                return Promise.resolve ('1');
            }
        };
        if (platform === 'ios') {
            window.webkit = { messageHandlers : { bridge : {} } };
        } else {
            window.androidBridge = {};
        }
    }, platform);
    await page.goto ('https://localhost/index.html');
    await page.locator ('.mobile_open_button').waitFor ();
    return page;
}

const WaitForModel = (page, name) => page.waitForFunction ((name) => document.getElementById ('main_file_name').textContent === name, name, { timeout : 60000 });
// The drawing buffer of the canvas is not preserved, so compare what is on screen.
const GetCanvas = async (page) => (await page.locator ('#main_viewer canvas').screenshot ()).toString ('base64');

await rm (outDir, { recursive : true, force : true });
await mkdir (outDir, { recursive : true });
const browser = await chromium.launch ({ executablePath : process.env.CHROMIUM_PATH, args : ['--enable-unsafe-swiftshader'] });
try {
    // Every format with a bundled library, plus the "open with" and export paths.
    const page = await OpenPage (browser, path.join (mobileDir, 'www'), 'android', { width : 390, height : 760 });
    assert.equal (await page.evaluate (() => getComputedStyle (document.body).backgroundColor), 'rgb(42, 43, 46)');
    assert.equal (await page.locator ('#open_file').getAttribute ('accept'), null);
    await page.screenshot ({ path : path.join (outDir, 'phone-start.png') });
    console.log ('ok - dark start page');

    await page.evaluate (() => window.listeners.appUrlOpen ({ url : 'content://provider/document/42' }));
    await WaitForModel (page, '42.stl');
    console.log ('ok - "open with" for a content uri without file name');

    await page.locator ('#open_file').setInputFiles (['solids.obj', 'solids.mtl'].map ((name) => path.join (rootDir, 'website/assets/models', name)));
    await WaitForModel (page, 'solids.obj');
    await page.waitForTimeout (500);
    await page.screenshot ({ path : path.join (outDir, 'phone-model.png') });
    console.log ('ok - file picker with several files');

    const session = await page.context ().newCDPSession (page);
    const Touch = (type, points) => session.send ('Input.dispatchTouchEvent', { type, touchPoints : points.map (([x, y], id) => ({ x, y, id })) });
    let image = await GetCanvas (page);
    for (const [gesture, frames] of [
        ['one finger orbit', [[[150, 400]], [[200, 430]], [[250, 460]]]],
        ['two finger pinch', [[[150, 400], [250, 400]], [[120, 400], [280, 400]], [[90, 400], [310, 400]]]],
        ['two finger pan', [[[150, 400], [250, 400]], [[170, 440], [270, 440]], [[190, 480], [290, 480]]]]
    ]) {
        await Touch ('touchStart', frames[0]);
        await Touch ('touchMove', frames[1]);
        await Touch ('touchMove', frames[2]);
        await Touch ('touchEnd', []);
        await page.waitForTimeout (300);
        const changed = await GetCanvas (page);
        assert.ok (changed !== image, gesture + ' did not change the view');
        image = changed;
        console.log ('ok - ' + gesture);
    }

    await page.evaluate (() => {
        const link = document.createElement ('a');
        link.href = URL.createObjectURL (new Blob (['abc']));
        link.download = 'model.stl';
        document.body.appendChild (link);
        link.click ();
        link.remove ();
    });
    await page.waitForFunction (() => window.calls.some ((call) => call.plugin === 'Share'));
    const calls = await page.evaluate (() => window.calls);
    assert.equal (calls.find ((call) => call.method === 'writeFile').options.data, 'YWJj');
    assert.deepEqual (calls.find ((call) => call.method === 'share').options.files, ['file:///cache/export/model.stl']);
    console.log ('ok - export goes to the share sheet');

    await page.evaluate (() => { window.location.hash = 'model=draco/Box.gltf,draco/Box.bin'; });
    await WaitForModel (page, 'Box.gltf');
    console.log ('ok - draco compressed gltf');
    assert.deepEqual (page.errors, []);

    const tablet = await OpenPage (browser, path.join (mobileDir, 'www'), 'ios', { width : 1180, height : 780 });
    assert.equal (await tablet.locator ('#open_file').getAttribute ('accept'), 'application/octet-stream');
    await tablet.evaluate (() => { window.location.hash = 'model=assets/models/DamagedHelmet.glb'; });
    await WaitForModel (tablet, 'DamagedHelmet.glb');
    await tablet.waitForTimeout (1500);
    await tablet.screenshot ({ path : path.join (outDir, 'tablet-model.png') });
    await tablet.locator ('.icon-light_mode').click ();
    await tablet.goto ('https://localhost/index.html');
    await tablet.locator ('.mobile_open_button').waitFor ();
    assert.equal (await tablet.evaluate (() => getComputedStyle (document.body).backgroundColor), 'rgb(255, 255, 255)');
    console.log ('ok - tablet layout, settings survive a reload');
    assert.deepEqual (tablet.errors, []);

    // The same injected test the iOS workflow runs in the simulator.
    const smokeDir = path.join (outDir, 'www');
    await cp (path.join (mobileDir, 'www'), smokeDir, { recursive : true });
    execFileSync (process.execPath, [path.join (mobileDir, 'scripts/inject-smoke-test.mjs'), smokeDir]);
    const smoke = await OpenPage (browser, smokeDir, 'ios', { width : 390, height : 760 });
    while (!smoke.messages.includes ('SMOKE DONE')) {
        await smoke.waitForEvent ('console', { timeout : 120000 });
    }
    const results = smoke.messages.filter ((message) => message.startsWith ('SMOKE '));
    console.log (results.join ('\n'));
    assert.equal (results.filter ((message) => message.startsWith ('SMOKE OK')).length, 5);

    assert.deepEqual (externalRequests, []);
    console.log ('ok - no external requests');
} finally {
    await browser.close ();
    await rm (path.join (outDir, 'www'), { recursive : true, force : true });
}
