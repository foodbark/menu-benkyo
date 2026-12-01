#!/usr/bin/env node
// Fetch one photo per food word from Japanese Wikipedia (its lead image, served by Wikimedia Commons)
// into site/img/, and write site/images.js mapping word id → file.
//   node tools/fetch-images.mjs            fetch what is missing
//   node tools/fetch-images.mjs --refetch  ignore what is already recorded
// The article is looked up by the word itself unless TITLES below says otherwise.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = path.join(ROOT, 'site');
const IMG = path.join(SITE, 'img');
const OUT = path.join(SITE, 'images.js');
const UA = 'menu-study-image-fetch/1.0 (personal study app; node fetch)';
const SIZE = 330; // a standard Wikimedia thumbnail width

// Decks where every word gets a picture unless marked false. In other decks only listed words do.
const FOOD_DECKS = new Set(['ingr', 'sushi', 'noodle', 'dish', 'nagano', 'drink', 'sweet']);

// word → article title, list of titles to try in order, or false for no picture.
// "File:Name.jpg" picks a specific Commons file instead of an article's lead image.
const TITLES = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'picture-titles.json'), 'utf8'));

const ctx = { window: {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(SITE, 'words.js'), 'utf8'), ctx);
const decks = ctx.window.DECKS;

let prev = {};
if (fs.existsSync(OUT) && !process.argv.includes('--refetch')) {
  const c = { window: {} };
  vm.createContext(c);
  vm.runInContext(fs.readFileSync(OUT, 'utf8'), c);
  prev = c.window.IMAGES || {};
}
fs.mkdirSync(IMG, { recursive: true });

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function get(url, binary) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (res.status === 429 || res.status >= 500) { await sleep(Math.max(+res.headers.get('retry-after') || 0, 3 * (attempt + 1)) * 1000); continue; }
    if (!res.ok) throw new Error(res.status + ' ' + url);
    return binary ? Buffer.from(await res.arrayBuffer()) : res.json();
  }
  throw new Error('gave up on ' + url);
}
function hash(s) {
  let h = 2166136261;
  for (const ch of Buffer.from(s)) h = Math.imul(h ^ ch, 16777619) >>> 0;
  return h.toString(36);
}
// Look up many titles per request: the API allows 50, and one request per word trips the rate limit.
async function lookupAll(titles) {
  const found = new Map(); // requested title → { url, file, page }
  const files = titles.filter(t => t.startsWith('File:'));
  const pages = titles.filter(t => !t.startsWith('File:'));
  for (const [list, base] of [
    [pages, 'https://ja.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=thumbnail|name&pilimit=50&pithumbsize=' + SIZE],
    [files, 'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url&iiurlwidth=' + SIZE],
  ]) {
    for (let i = 0; i < list.length; i += 40) {
      const chunk = list.slice(i, i + 40);
      const q = (await get(base + '&titles=' + encodeURIComponent(chunk.join('|')))).query;
      const hop = new Map();
      for (const m of [...(q.normalized || []), ...(q.redirects || [])]) hop.set(m.from, m.to);
      const byTitle = new Map(Object.values(q.pages).map(p => [p.title, p]));
      for (const t of chunk) {
        let cur = t;
        for (let n = 0; n < 4 && hop.has(cur); n++) cur = hop.get(cur);
        const p = byTitle.get(cur);
        if (!p) continue;
        if (p.thumbnail) found.set(t, { url: p.thumbnail.source, file: p.pageimage, page: p.title });
        else if (p.imageinfo) found.set(t, { url: p.imageinfo[0].thumburl, file: t.slice(5), page: t });
      }
      await sleep(1500);
    }
  }
  return found;
}

const images = {};
const missing = [];
const todo = [];
for (const d of decks) {
  for (const [jp] of d.items) {
    const id = d.id + ':' + jp;
    const spec = TITLES[id] !== undefined ? TITLES[id] : TITLES[jp];
    if (spec === false || (spec === undefined && !FOOD_DECKS.has(d.id))) continue;
    const tries = [].concat(spec === undefined ? jp : spec);
    const had = prev[id];
    if (had && tries[0] === had.want && fs.existsSync(path.join(SITE, had.f))) { images[id] = had; continue; }
    todo.push({ id, tries });
  }
}
const found = await lookupAll([...new Set(todo.flatMap(t => t.tries))]);
for (const { id, tries } of todo) {
  const want = tries.find(t => found.has(t));
  if (!want) { missing.push(id + '  (tried ' + tries.join(', ') + ')'); continue; }
  const hit = found.get(want);
  const ext = (hit.url.split('?')[0].match(/\.(jpe?g|png|gif|webp)$/i) || [, 'jpg'])[1].toLowerCase();
  const f = 'img/' + hash(id) + '.' + ext;
  try {
    fs.writeFileSync(path.join(SITE, f), await get(hit.url, true));
  } catch (e) { missing.push(id + '  (download failed: ' + e.message + ')'); continue; }
  await sleep(400);
  images[id] = { f, want, page: hit.page, file: hit.file };
  console.log('ok  ', id, '←', hit.page);
}

// Drop files no longer referenced.
const keep = new Set(Object.values(images).map(i => path.basename(i.f)));
for (const f of fs.readdirSync(IMG)) if (!keep.has(f)) fs.unlinkSync(path.join(IMG, f));

fs.writeFileSync(OUT,
  '// Generated by tools/fetch-images.mjs. Photos are from Wikimedia Commons via Japanese Wikipedia;\n' +
  '// "file" is the Commons file name, where each photo\'s author and licence are listed.\n' +
  'window.IMAGES = ' + JSON.stringify(images, null, 1) + ';\n');
console.log(`\n${Object.keys(images).length} pictures, ${missing.length} not found`);
if (missing.length) console.log(missing.join('\n'));
