import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { FileNameFromUri, GetExtension, SniffExtension } from '../src/format-sniffer.js';

const modelsUrl = new URL ('../../website/assets/models/', import.meta.url);
const ignored = ['bin', 'md', 'mtl', 'png', 'txt'];

test ('detects the format of every sample model from its content', async () => {
    for (const name of await readdir (modelsUrl)) {
        const extension = GetExtension (name);
        if (ignored.includes (extension)) {
            continue;
        }
        const content = await readFile (new URL (name, modelsUrl));
        const buffer = content.buffer.slice (content.byteOffset, content.byteOffset + content.byteLength);
        assert.equal (SniffExtension (buffer), extension, name);
    }
});

test ('returns null for unknown content', () => {
    assert.equal (SniffExtension (new TextEncoder ().encode ('hello world').buffer), null);
    assert.equal (SniffExtension (new ArrayBuffer (0)), null);
});

test ('extracts file names from uris', () => {
    assert.equal (FileNameFromUri ('file:///var/mobile/Documents/Inbox/my%20part.stl'), 'my part.stl');
    assert.equal (FileNameFromUri ('content://com.android.externalstorage.documents/document/primary%3ADownload%2Fpart.stp'), 'part.stp');
    assert.equal (FileNameFromUri ('content://media/external/file/42'), '42');
    assert.equal (FileNameFromUri ('file:///tmp/100%.stl'), '100%.stl');
});
