// Android content:// URIs often hide the original file name, so the extension
// that the importer needs has to be derived from the file content.

export const ModelExtensions = [
    '3dm', '3ds', '3mf', 'amf', 'bim', 'brep', 'brp', 'dae', 'fbx', 'fcstd', 'glb', 'gltf',
    'ifc', 'iges', 'igs', 'step', 'stp', 'stl', 'obj', 'off', 'ply', 'wrl', 'zip'
];

export function GetExtension (fileName)
{
    const point = fileName.lastIndexOf ('.');
    return point === -1 ? '' : fileName.substring (point + 1).toLowerCase ();
}

export function FileNameFromUri (uri)
{
    const path = uri.split (/[?#]/u)[0];
    let name = path.substring (path.lastIndexOf ('/') + 1);
    try {
        name = decodeURIComponent (name);
    } catch {
        // keep the encoded name
    }
    // document ids look like "primary:Download/part.stl"
    return name.substring (Math.max (name.lastIndexOf ('/'), name.lastIndexOf (':')) + 1);
}

export function SniffExtension (buffer)
{
    const bytes = new Uint8Array (buffer);
    const decoder = new TextDecoder ('latin1');
    const head = decoder.decode (bytes.subarray (0, 65536));
    const text = head.replace (/^\u00ef\u00bb\u00bf/u, '').trimStart ();

    if (head.startsWith ('glTF')) {
        return 'glb';
    }
    if (head.startsWith ('3D Geometry File Format')) {
        return '3dm';
    }
    if (head.startsWith ('Kaydara FBX Binary') || text.startsWith ('; FBX')) {
        return 'fbx';
    }
    if (head.startsWith ('PK\u0003\u0004')) {
        const tail = decoder.decode (bytes.subarray (Math.max (0, bytes.length - 65536)));
        if (/3D\/[^/]*\.model/iu.test (head + tail)) {
            return '3mf';
        }
        if (/\.amf/iu.test (head + tail)) {
            return 'amf';
        }
        return (head + tail).includes ('Document.xml') ? 'fcstd' : 'zip';
    }
    if (bytes.length > 84) {
        const triangleCount = new DataView (buffer).getUint32 (80, true);
        if (84 + triangleCount * 50 === bytes.length) {
            return 'stl';
        }
    }
    if (head.startsWith ('MM')) {
        return '3ds';
    }
    if (text.startsWith ('ISO-10303-21')) {
        return /FILE_SCHEMA\s*\(\s*\(\s*'IFC/iu.test (head) ? 'ifc' : 'stp';
    }
    if (text.startsWith ('#VRML')) {
        return 'wrl';
    }
    if (/^ply\s/u.test (text)) {
        return 'ply';
    }
    if (/^(ST)?(C)?(N)?OFF\s/u.test (text)) {
        return 'off';
    }
    if (/^solid\b/iu.test (text)) {
        return 'stl';
    }
    if (text.includes ('CASCADE Topology') || text.startsWith ('DBRep_DrawableShape')) {
        return 'brep';
    }
    if (text.startsWith ('<')) {
        if (text.includes ('<COLLADA')) {
            return 'dae';
        }
        if (text.includes ('<amf')) {
            return 'amf';
        }
    }
    if (text.startsWith ('{')) {
        return text.includes ('"schema_version"') ? 'bim' : 'gltf';
    }
    if (/^.{72}S\s*\d+\s*$/mu.test (head.substring (0, 200))) {
        return 'igs';
    }
    if (/^(mtllib|usemtl|o|g|v|vn|vt)\s/mu.test (text)) {
        return 'obj';
    }
    return null;
}
