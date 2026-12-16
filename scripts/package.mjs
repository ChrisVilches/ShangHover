#!/usr/bin/env node
// Packages extension/ into store-ready archives:
//   dist/hanzi-hover-<version>-chrome.zip   (Chrome Web Store, or unzip + "Load unpacked")
//   dist/hanzi-hover-<version>-firefox.zip  (addons.mozilla.org, or about:debugging)
// The Chrome build drops Firefox-only manifest keys (and vice versa) so neither store
// warns about unrecognised fields. Requires the `zip` command.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'extension');
const DIST = path.join(ROOT, 'dist');
const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));

const targets = {
  chrome(m) {
    delete m.browser_specific_settings;
    m.background = { service_worker: m.background.service_worker, type: m.background.type };
    return m;
  },
  firefox(m) {
    m.background = { scripts: m.background.scripts, type: m.background.type };
    // Firefox plays audio from its background page; it has no offscreen API.
    m.permissions = m.permissions.filter((p) => p !== 'offscreen');
    return m;
  },
};

fs.mkdirSync(DIST, { recursive: true });
for (const [name, transform] of Object.entries(targets)) {
  const stage = path.join(DIST, name);
  fs.rmSync(stage, { recursive: true, force: true });
  fs.cpSync(SRC, stage, { recursive: true, filter: (p) => !path.basename(p).startsWith('.') });
  const m = transform(structuredClone(manifest));
  fs.writeFileSync(path.join(stage, 'manifest.json'), JSON.stringify(m, null, 2) + '\n');
  const zip = path.join(DIST, `hanzi-hover-${manifest.version}-${name}.zip`);
  fs.rmSync(zip, { force: true });
  execFileSync('zip', ['-qr9', zip, '.'], { cwd: stage });
  console.log(`${path.relative(ROOT, zip)}  ${(fs.statSync(zip).size / 1e6).toFixed(1)} MB  (unpacked: ${path.relative(ROOT, stage)}/)`);
}
