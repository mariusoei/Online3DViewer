// Test only: makes a built copy of the app load sample models one after the other and
// log the outcome. Usage: node inject-smoke-test.mjs <directory with index.html>
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const models = ['as1_pe_203.stp', 'ArchDetail.FCStd', 'haus.ifc', 'RhinoLogo.3dm', 'DamagedHelmet.glb'];

async function Run (models)
{
    const Wait = (time) => new Promise ((resolve) => setTimeout (resolve, time));
    await Wait (1000);
    for (const model of models) {
        document.getElementById ('main_file_name').textContent = '';
        window.location.hash = 'model=assets/models/' + model;
        let loaded = false;
        for (let i = 0; i < 240 && !loaded; i++) {
            await Wait (250);
            loaded = document.getElementById ('main_file_name').textContent === model;
        }
        console.log ('SMOKE ' + (loaded ? 'OK ' : 'FAILED ') + model);
    }
    console.log ('SMOKE DONE');
}

const file = path.join (process.argv[2], 'index.html');
const html = await readFile (file, 'utf8');
const script = '<script>window.addEventListener ("load", () => { (' + Run.toString () + ') (' + JSON.stringify (models) + '); });</script>';
await writeFile (file, html.replace ('</head>', () => script + '\n</head>'));
