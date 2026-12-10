import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { badRequest } from './http.js';
/**
 * Storage for uploaded game builds. Local disk by default (served at /builds); swap `writeObject` for an
 * S3/R2/GCS implementation in production — see docs/deployment.md. Paths are content-addressed by game + version.
 */
export const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR ?? './storage');
export const BUILDS_PUBLIC_BASE = process.env.BUILDS_PUBLIC_BASE ?? '/builds';
const ALLOWED = new Set(['.html', '.js', '.mjs', '.css', '.json', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.mp3', '.ogg', '.wav', '.m4a', '.woff', '.woff2', '.ttf', '.wasm', '.txt', '.atlas', '.fnt', '.xml', '.ico', '.mp4', '.webm']);
const MAX_FILES = 2000;
const MAX_UNCOMPRESSED = 100 * 1024 * 1024;
async function writeObject(key, data) {
    const full = path.join(STORAGE_DIR, key);
    if (!full.startsWith(STORAGE_DIR + path.sep))
        throw badRequest('Invalid path');
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data);
}
/** Validates and extracts a zipped HTML5 build. Returns the public entry URL and total size. */
export async function storeBuild(gameSlug, version, zip) {
    let archive;
    try {
        archive = new AdmZip(zip);
    }
    catch {
        throw badRequest('Upload must be a valid .zip file');
    }
    const entries = archive.getEntries().filter((e) => !e.isDirectory);
    if (!entries.length)
        throw badRequest('Archive is empty');
    if (entries.length > MAX_FILES)
        throw badRequest(`Too many files (max ${MAX_FILES})`);
    // Support zips that wrap everything in one top-level folder
    const names = entries.map((e) => e.entryName.replace(/\\/g, '/'));
    const prefix = names.every((n) => n.includes('/')) && new Set(names.map((n) => n.split('/')[0])).size === 1 ? names[0].split('/')[0] + '/' : '';
    if (!names.includes(`${prefix}index.html`))
        throw badRequest('Build must contain index.html at its root');
    let total = 0;
    const safeVersion = version.replace(/[^a-zA-Z0-9._-]/g, '_');
    for (const e of entries) {
        const rel = e.entryName.replace(/\\/g, '/').slice(prefix.length);
        if (!rel || rel.startsWith('/') || rel.split('/').some((p) => p === '..' || p.startsWith('.')))
            throw badRequest(`Unsafe path in archive: ${e.entryName}`);
        const ext = path.extname(rel).toLowerCase();
        if (!ALLOWED.has(ext))
            throw badRequest(`File type not allowed: ${rel}`);
        const data = e.getData();
        total += data.length;
        if (total > MAX_UNCOMPRESSED)
            throw badRequest('Build is larger than 100 MB uncompressed');
        await writeObject(`builds/${gameSlug}/${safeVersion}/${rel}`, data);
    }
    return { entryUrl: `${BUILDS_PUBLIC_BASE}/${gameSlug}/${safeVersion}/index.html`, files: entries.length, bytes: total };
}
//# sourceMappingURL=storage.js.map