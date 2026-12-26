import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { FileNameFromUri, GetExtension, ModelExtensions, SniffExtension } from './format-sniffer.js';
import './mobile.css';

// The viewer keeps its settings in cookies, which WKWebView does not store for
// the capacitor:// scheme. Keep the same interface, but back it by localStorage.
function InstallCookieStorage ()
{
    const prefix = 'cookie:';
    Object.defineProperty (document, 'cookie', {
        configurable : true,
        get : () => {
            return Object.keys (localStorage)
                .filter ((key) => key.startsWith (prefix))
                .map ((key) => key.substring (prefix.length) + '=' + localStorage.getItem (key))
                .join ('; ');
        },
        set : (cookie) => {
            const pair = cookie.split (';')[0];
            const separator = pair.indexOf ('=');
            if (separator > 0) {
                localStorage.setItem (prefix + pair.substring (0, separator).trim (), pair.substring (separator + 1).trim ());
            }
        }
    });
    if (localStorage.getItem (prefix + 'ov_theme_id') === null) {
        document.cookie = 'ov_theme_id=2';
        document.cookie = 'ov_background_color=42,43,46,255';
    }
}

function ShowError (title, error)
{
    console.error (title, error);
    window.OV.UI.ShowMessageDialog (title, 'Please try again or choose another file.', null);
}

// Hands files to the viewer through its own file input, so the regular import code path is used.
function LoadFiles (files)
{
    const transfer = new DataTransfer ();
    for (const file of files) {
        transfer.items.add (file);
    }
    const input = document.getElementById ('open_file');
    input.files = transfer.files;
    input.dispatchEvent (new Event ('change'));
}

let lastOpened = { url : null, time : 0 };

async function OpenFileUrl (url)
{
    if (!/^(file|content):\/\//u.test (url)) {
        return;
    }
    // On a cold start the same url can arrive as launch url and as event.
    const now = Date.now ();
    if (lastOpened.url === url && now - lastOpened.time < 3000) {
        return;
    }
    lastOpened = { url : url, time : now };

    try {
        const response = await fetch (Capacitor.convertFileSrc (url));
        if (!response.ok) {
            throw new Error ('HTTP status ' + response.status);
        }
        const buffer = await response.arrayBuffer ();
        let name = FileNameFromUri (url) || 'model';
        if (!ModelExtensions.includes (GetExtension (name))) {
            const extension = SniffExtension (buffer);
            if (extension !== null) {
                name += '.' + extension;
            }
        }
        // The importer passes names through decodeURI, which rejects a stray percent sign.
        LoadFiles ([new File ([buffer], name.replaceAll ('%', '_'))]);
    } catch (error) {
        ShowError ('Failed to open the file', error);
        return;
    }

    // iOS copies every opened document to the inbox of the app. It is in memory now.
    if (url.includes ('/Documents/Inbox/')) {
        Filesystem.deleteFile ({ path : url }).catch (() => {});
    }
}

async function InstallOpenWith ()
{
    App.addListener ('appUrlOpen', (event) => {
        OpenFileUrl (event.url);
    });
    const launch = await App.getLaunchUrl ();
    // The page can be reloaded while the app is running, open the launch url only once.
    if (launch && launch.url && sessionStorage.getItem ('launchUrl') !== launch.url) {
        sessionStorage.setItem ('launchUrl', launch.url);
        OpenFileUrl (launch.url);
    }
}

function BlobToBase64 (blob)
{
    return new Promise ((resolve, reject) => {
        const reader = new FileReader ();
        reader.onload = () => resolve (reader.result.substring (reader.result.indexOf (',') + 1));
        reader.onerror = () => reject (reader.error);
        reader.readAsDataURL (blob);
    });
}

async function SaveDownload (url, fileName)
{
    let uri = null;
    try {
        const blob = await (await fetch (url)).blob ();
        const result = await Filesystem.writeFile ({
            path : 'export/' + (fileName.replace (/[/\\:]/gu, '_') || 'model'),
            data : await BlobToBase64 (blob),
            directory : Directory.Cache,
            recursive : true
        });
        uri = result.uri;
    } catch (error) {
        ShowError ('Failed to save the file', error);
        return;
    }
    // Rejects when the user closes the share sheet.
    await Share.share ({ files : [uri] }).catch (() => {});
}

// Web views ignore <a download>, so exports are handed to the system share sheet.
function InstallDownloads ()
{
    document.addEventListener ('click', (event) => {
        const link = event.target.closest ? event.target.closest ('a[download]') : null;
        if (link !== null) {
            event.preventDefault ();
            SaveDownload (link.href, link.download);
        }
    }, true);
}

function InstallBackButton ()
{
    App.addListener ('backButton', (event) => {
        const overlay = document.querySelector ('.ov_modal_overlay');
        if (overlay !== null) {
            overlay.click ();
        } else if (event.canGoBack) {
            window.history.back ();
        } else {
            App.minimizeApp ();
        }
    });
}

function InstallFilePicker ()
{
    const input = document.getElementById ('open_file');
    if (Capacitor.getPlatform () === 'ios') {
        // public.data: every file is selectable, but no camera or photo library entries are offered.
        input.accept = 'application/octet-stream';
    }
    input.addEventListener ('click', () => {
        // Allows opening the same file twice in a row.
        input.value = '';
    });

    const intro = document.getElementById ('intro_dragdrop_text');
    const button = document.createElement ('button');
    button.type = 'button';
    button.className = 'mobile_open_button';
    button.textContent = 'Open 3D model';
    button.addEventListener ('click', () => input.click ());
    intro.replaceChildren (button);
}

InstallCookieStorage ();
window.addEventListener ('load', () => {
    // Let the load handler of the viewer finish first.
    setTimeout (() => {
        InstallFilePicker ();
        if (Capacitor.isNativePlatform ()) {
            InstallDownloads ();
            InstallBackButton ();
            InstallOpenWith ();
        }
    }, 0);
});
