// What kind of file each file is, and what kind of building each folder becomes.
//
//   project root                     -> town hall
//   tests, spec, e2e, __tests__      -> lab
//   scripts, bin, tools              -> tool shed
//   otherwise, by what most files are:
//     code   (.ts .py .go ...)       -> by what the folder is for:
//       server, api, hooks, routes, services ...   -> keep (a little castle)
//       client, ui, web, components, pages ...      -> market hall
//       shared, lib, common, core, utils, types ... -> guild house
//       anything else                               -> workshop
//     docs   (.md .txt ...)          -> library
//     data   (.json .yaml ...)       -> barn
//     media  (.png .svg .mp3 ...)    -> gallery
//
// The server doesn't care; the town uses it for looks (and for the props
// outside each building, which workers walk around).

import type { Building } from './town.ts';

export type FileKind = 'code' | 'doc' | 'data' | 'media' | 'other';
export type BuildingKind = 'hall' | 'keep' | 'market' | 'guild' | 'workshop' | 'library' | 'barn' | 'gallery' | 'shed' | 'lab';

const EXTENSIONS: Record<Exclude<FileKind, 'other'>, string[]> = {
  code: [
    'ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'go', 'rs', 'java', 'kt', 'swift', 'c', 'h', 'cc', 'cpp', 'hpp',
    'cs', 'rb', 'php', 'scala', 'dart', 'lua', 'sh', 'bash', 'zsh', 'html', 'css', 'scss', 'vue', 'svelte', 'sql',
  ],
  doc: ['md', 'mdx', 'txt', 'rst', 'adoc', 'pdf', 'doc', 'docx'],
  data: ['json', 'jsonc', 'yaml', 'yml', 'toml', 'ini', 'env', 'xml', 'csv', 'lock', 'plist', 'cfg', 'conf'],
  media: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'bmp', 'mp3', 'wav', 'ogg', 'mp4', 'mov', 'ttf', 'otf', 'woff', 'woff2'],
};

const KIND_BY_EXTENSION = new Map<string, FileKind>(
  Object.entries(EXTENSIONS).flatMap(([kind, exts]) => exts.map((ext) => [ext, kind as FileKind])),
);

export function fileKind(file: string): FileKind {
  const name = file.split('/').pop()!;
  const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  return KIND_BY_EXTENSION.get(ext) ?? 'other';
}

const BUILDING_BY_FILES: Record<FileKind, BuildingKind> = {
  code: 'workshop', doc: 'library', data: 'barn', media: 'gallery', other: 'barn',
};

// Code folders, by what they're for (the folder's own name).
const CODE_ROLES: [RegExp, BuildingKind][] = [
  [/^(server|api|backend|routes?|hooks|handlers?|controllers?|services?|middlewares?|workers?|jobs|adapters?)$/, 'keep'],
  [/^(client|ui|frontend|web|app|components?|views?|pages?|screens?|styles?|widgets?)$/, 'market'],
  [/^(shared|lib|libs|common|core|utils?|helpers?|types|models?|pkg|packages|internal)$/, 'guild'],
];

export function buildingKind(b: Building): BuildingKind {
  if (b.planned) return b.planned.kind;
  if (b.folder === '') return 'hall';
  const name = b.folder.split('/').pop()!.toLowerCase();
  if (/^(tests?|specs?|e2e|__tests__)$/.test(name)) return 'lab';
  if (/^(scripts?|bin|tools)$/.test(name)) return 'shed';

  const counts = new Map<FileKind, number>();
  for (const d of b.desks) counts.set(fileKind(d.file), (counts.get(fileKind(d.file)) ?? 0) + 1);
  let most: FileKind = 'other';
  for (const [kind, n] of counts) if (n > (counts.get(most) ?? 0)) most = kind;
  if (most === 'code') return CODE_ROLES.find(([pattern]) => pattern.test(name))?.[1] ?? 'workshop';
  return BUILDING_BY_FILES[most];
}
