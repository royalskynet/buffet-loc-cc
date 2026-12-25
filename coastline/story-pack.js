import { ART as dinnerART } from './art-map.js';

export let ART = { ...dinnerART };
export let meta = null;
let currentId = 'dinner';
let baseDir = '';
let stories = [];

function cleanDir(dir) {
  return typeof dir === 'string' ? dir.replace(/^\/+|\/+$/g, '') : '';
}

function withBase(file) {
  return baseDir ? `${baseDir}/${file}` : file;
}

export function currentStoryId() {
  return currentId;
}

export function storagePrefix() {
  return `coastline-${currentId}`;
}

export function storyList() {
  return stories.map((story) => ({ ...story }));
}

export function storyJsonPath() {
  return withBase('story.json');
}

export function casebookPath() {
  return withBase('casebook.json');
}

export function artManifestPath() {
  return withBase('art-manifest.json');
}

export function artPath(key) {
  return withBase(`art/${key}.webp`);
}

export function titleArtKey() {
  return typeof meta?.titleArt === 'string' && meta.titleArt ? meta.titleArt : 'title';
}

export async function loadStoryPack() {
  const res = await fetch('stories.json');
  if (!res.ok) throw new Error('missing stories.json');
  const list = await res.json();
  stories = Array.isArray(list) ? list.filter((story) => story && typeof story.id === 'string') : [];
  const wanted = new URLSearchParams(location.search).get('story');
  const entry = stories.find((story) => story.id === wanted)
    || stories.find((story) => story.id === 'dinner')
    || stories[0];
  if (!entry) throw new Error('missing story entry');
  currentId = entry.id;
  baseDir = cleanDir(entry.dir);

  const metaRes = await fetch(withBase('meta.json'));
  if (!metaRes.ok) throw new Error(`missing meta for ${currentId}`);
  meta = await metaRes.json();

  ART = currentId === 'dinner' ? { ...dinnerART } : {};
  if (currentId !== 'dinner') {
    const mapRes = await fetch(withBase('art-map.json'));
    if (mapRes.ok) {
      const map = await mapRes.json();
      if (map && typeof map === 'object' && !Array.isArray(map)) ART = map;
    }
  }
  return meta;
}
