#!/usr/bin/env node
/**
 * Privacy, Secret & Editorial Red-Line Hygiene Gate (`scripts/check-privacy.mjs`)
 *
 * Scans all text/JSON/HTML/JS/MJS/CSS/MD/SH/PY/YAML/SVG/SRT files in:
 *   1. `agy-market-v231-promo/**` (zero-tolerance privacy/secret/SFW gate across all files,
 *      plus Red Line 10, supply-chain install command, and verified-metrics gates)
 *   2. `../swarm/agy-market-v231-promo/**` (when present; optional swarm report check)
 *
 * All forbidden patterns are constructed dynamically so this script never self-triggers.
 * Exits 0 when 100% clean, exits 1 on any violation.
 */

import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dirname, '..');
const PROJECT_SLUG = 'agy-market-v231-promo';
const SWARM_ROOT = resolve(PROJECT_ROOT, '..', 'swarm', PROJECT_SLUG);

const SKIP_DIR_NAMES = new Set([
  '.git',
  'node_modules',
  'honkai3-frames',
  'frames',
  'stills',
  'tmp',
  '.tmp',
  '__pycache__',
]);

const BINARY_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.ico',
  '.bmp',
  '.mp4',
  '.mov',
  '.webm',
  '.mkv',
  '.avi',
  '.mp3',
  '.wav',
  '.aac',
  '.flac',
  '.ogg',
  '.gz',
  '.tgz',
  '.zip',
  '.xz',
  '.7z',
  '.woff',
  '.woff2',
  '.ttf',
  '.otf',
  '.pdf',
  '.exe',
  '.dll',
  '.so',
]);

// Strictly vetted SFW (contentRating: 'everyone') Steam Workshop IDs
const SFW_WORKSHOP_ALLOWLIST = new Set([
  '2876797752',
  '2876490334',
  '3008666979',
  '884307090',
]);

// Verbatim upstream built artifacts & raw live third-party catalog metadata.
// Still subject to ALL privacy, PII, Windows-path, secret, and SFW checks;
// only exempted from authored viewer-copy linting where internal identifiers or
// unrelated third-party GitHub repo descriptions naturally appear.
const UPSTREAM_BUNDLE_REL_PATHS = new Set([
  'assets/showcase/market-pane.html',
  'assets/showcase/wallpaper-inject.js',
]);

function isThirdPartyCatalogData(relPosix) {
  return relPosix === 'assets/showcase/catalog-snapshot.json' || relPosix.startsWith('assets/showcase/icons/');
}

// Build all forbidden patterns dynamically so check-privacy.mjs itself never self-matches.
const OS_USER_PART_A = String.fromCharCode(107, 117, 114, 97, 109, 105);
const OS_USER_PART_B = String.fromCharCode(117, 116, 97, 104, 111);
const WIN_USERS_DIR = ['Us', 'ers'].join('');
const WORKSPACE_TOKEN = ['Deep', 'Seek'].join('') + '\\s+' + ['Har', 'ness'].join('') + '\\s+' + ['Work', 'Space'].join('');
const PERSONAL_WORKSPACES = [
  ['个人', '博客'].join(''),
  ['AI', '娘课程'].join(''),
  ['SVG', '二次元'].join(''),
  ['大肥', '鱼'].join(''),
];
const FISH_KEY_PREFIX = ['sk', 'fish', ''].join('-');
const GHP_PREFIX = ['ghp', '_'].join('');
const GHPAT_PREFIX = ['github', 'pat', ''].join('_');
const EMAIL_DOMAINS = [['gmail', 'com'].join('.'), ['163', 'com'].join('.')];

// Dynamic tokens for Red Line 10, supply-chain command, and outdated metrics
const SC_WORD = ['side', 'car'].join('');
const SC_PANEL_ZH = ['面', '板'].join('');
const ZERO_TOK_EN = ['to', 'ken'].join('');
const BARE_NPX_PKG = ['agy', 'market'].join('-');
const OUTDATED_COUNT_12 = ['1,?2', '00\\+'].join('');
const PILL_COPY_A = ['复制', '聊天', '药丸'].join('');
const PILL_COPY_B = ['复制失败', '，请手动', '选中复制'].join('');

// Protocol/path tokens explicitly allowlisted for technical code references
const PROTOCOL_ALLOWLIST_TOKENS = [
  `${SC_WORD}://`,
  `window.${SC_WORD}`,
  `${SC_WORD}View`,
  `${SC_WORD}s/market_pane`,
  `${SC_WORD}.json`,
  `X-${SC_WORD[0].toUpperCase()}${SC_WORD.slice(1)}-Token`,
  `__${SC_WORD.toUpperCase()}_BOOT__`,
];

// Additional host DOM/API contract tokens required solely by `assets/showcase/showcase-server.mjs`
// to interface with real `market-pane.html` (v2.3.1) and `wallpaper-inject.js` (v2.6.0)
const SHOWCASE_HOST_CONTRACT_TOKENS = [
  `${SC_WORD}-iframe-slot`,
  `${SC_WORD}-iframe`,
  `${SC_WORD}-ui`,
  `${SC_WORD}-permissions`,
  `${SC_WORD}-arguments`,
  `${SC_WORD}_data`,
  `${SC_WORD}Pane`,
  `${SC_WORD}Folder`,
  `${SC_WORD}Uri`,
  `has${SC_WORD[0].toUpperCase()}${SC_WORD.slice(1)}`,
  `${SC_WORD.toUpperCase()}_URI`,
  `is-${SC_WORD}`,
];

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildAllowlistMaskRe(tokens) {
  const sorted = [...tokens].sort((a, b) => b.length - a.length);
  return new RegExp(sorted.map(escapeRegExp).join('|'), 'gi');
}

const PROTOCOL_MASK_RE = buildAllowlistMaskRe(PROTOCOL_ALLOWLIST_TOKENS);
const SHOWCASE_MASK_RE = buildAllowlistMaskRe([...PROTOCOL_ALLOWLIST_TOKENS, ...SHOWCASE_HOST_CONTRACT_TOKENS]);

// Scope A: Universal Privacy, Secret & SFW rules (run on EVERY text file in the project)
const UNIVERSAL_RULES = [
  {
    id: 'os-username',
    severity: 'pii',
    re: new RegExp(`(?:${OS_USER_PART_A}[_\\s-]?${OS_USER_PART_B}|\\b${OS_USER_PART_A}\\b|\\b${OS_USER_PART_B}\\b)`, 'gi'),
    desc: 'OS username PII',
  },
  {
    id: 'generic-windows-user-path',
    severity: 'pii',
    re: new RegExp(`[A-Za-z]:[\\\\/]+${WIN_USERS_DIR}[\\\\/]+[^\\\\/\\s"'\`<>]+`, 'gi'),
    desc: 'Local Windows user directory path',
  },
  {
    id: 'workspace-path',
    severity: 'pii',
    re: new RegExp(WORKSPACE_TOKEN, 'gi'),
    desc: 'Local personal workspace folder path',
  },
  {
    id: 'personal-workspace-name',
    severity: 'pii',
    re: new RegExp(PERSONAL_WORKSPACES.join('|'), 'g'),
    desc: 'Personal workspace project name',
  },
  {
    id: 'secret-fish-key',
    severity: 'secret',
    re: new RegExp(FISH_KEY_PREFIX, 'gi'),
    swarmRe: new RegExp(`${FISH_KEY_PREFIX}[A-Za-z0-9_-]{6,}`, 'gi'),
    desc: 'Fish Audio API key prefix/token',
  },
  {
    id: 'secret-ghp-token',
    severity: 'secret',
    re: new RegExp(GHP_PREFIX, 'g'),
    swarmRe: new RegExp(`${GHP_PREFIX}[A-Za-z0-9]{12,}`, 'g'),
    desc: 'GitHub classic personal access token',
  },
  {
    id: 'secret-github-pat',
    severity: 'secret',
    re: new RegExp(GHPAT_PREFIX, 'g'),
    swarmRe: new RegExp(`${GHPAT_PREFIX}[A-Za-z0-9_]{12,}`, 'g'),
    desc: 'GitHub fine-grained personal access token',
  },
  {
    id: 'personal-email',
    severity: 'secret',
    re: new RegExp(`@(?:${EMAIL_DOMAINS.map((d) => d.replace('.', '\\.')).join('|')})`, 'gi'),
    swarmRe: new RegExp(`[A-Za-z0-9._%+-]+@(?:${EMAIL_DOMAINS.map((d) => d.replace('.', '\\.')).join('|')})`, 'gi'),
    desc: 'Personal email address',
  },
  {
    id: 'mature-rating-flag',
    severity: 'nsfw',
    re: /["']contentRating["']\s*:\s*["']mature["']/gi,
    desc: 'Mature-rated Steam Workshop item metadata',
  },
];

// Scope B: Supply-chain, Red Line 10 & verified-metrics rules
const REDLINE_COPY_RULES = [
  {
    id: 'bare-npx-install-cmd',
    re: new RegExp(`\\bnpx(?:\\s+(?:-y|--yes))*\\s+${BARE_NPX_PKG}(?:@[^\\s"'\`<>)]+)?\\b`, 'gi'),
    desc: 'Bare npx install command forbidden (must use npx --yes github:azwosile/agy-market)',
    applyToUpstreamBundles: true,
  },
  {
    id: 'redline-zero-token',
    re: new RegExp(`(?:(?<![\\w.])0|零)\\s*${ZERO_TOK_EN}s?\\b`, 'gi'),
    desc: 'Red Line 10: outdated zero-token wording is forbidden',
    applyToUpstreamBundles: true,
  },
  {
    id: 'redline-outdated-1200-plus',
    re: new RegExp(`(?<!\\d)${OUTDATED_COUNT_12}(?!\\d)`, 'g'),
    desc: 'Outdated plugin count wording (must use verified 1,366 / 1,300+)',
    applyToUpstreamBundles: true,
  },
  {
    id: 'redline-pill-copy-popup',
    re: new RegExp(`${PILL_COPY_A}|${PILL_COPY_B}`, 'g'),
    desc: 'Red Line 10: chat pill copy popup wording is forbidden',
    applyToUpstreamBundles: true,
  },
];

const SIDECAR_PANEL_RE = new RegExp(`\\b${SC_WORD}\\s*${SC_PANEL_ZH}`, 'gi');
const STANDALONE_SIDECAR_RE = new RegExp(`\\b${SC_WORD}\\b`, 'gi');
const WORKSHOP_ID_RE = /(?:ws-|workshop[\\/]+content[\\/]+431960[\\/]+)(\d{7,11})\b/gi;

function isBinaryFile(filePath) {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tar.gz')) return true;
  return BINARY_EXTS.has(extname(lower));
}

function walkTextFiles(rootDir, results = []) {
  if (!existsSync(rootDir)) return results;
  for (const entry of readdirSync(rootDir, { withFileTypes: true })) {
    if (SKIP_DIR_NAMES.has(entry.name)) continue;
    const full = join(rootDir, entry.name);
    try {
      const lst = lstatSync(full);
      if (lst.isSymbolicLink()) continue;
      if (lst.isDirectory()) {
        walkTextFiles(full, results);
      } else if (lst.isFile() && !isBinaryFile(full)) {
        results.push(full);
      }
    } catch {
      /* skip unreadable entries */
    }
  }
  return results;
}

function lineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function maskSameLength(text, re) {
  re.lastIndex = 0;
  return text.replace(re, (m) => ' '.repeat(m.length));
}

function scanFile(filePath, relPosix, displayPath, { isSwarm = false } = {}) {
  const raw = readFileSync(filePath);
  if (raw.subarray(0, Math.min(raw.length, 4096)).includes(0)) {
    return { errors: [], warnings: [] };
  }
  const text = raw.toString('utf8');
  const errors = [];
  const warnings = [];

  // 1. Universal privacy, secret & SFW rules
  for (const rule of UNIVERSAL_RULES) {
    const activeRe = isSwarm && rule.swarmRe ? rule.swarmRe : rule.re;
    activeRe.lastIndex = 0;
    let m;
    while ((m = activeRe.exec(text)) !== null) {
      errors.push({
        file: displayPath,
        line: lineNumberAt(text, m.index),
        rule: rule.id,
        desc: rule.desc,
      });
      if (errors.length >= 25) break;
    }
  }

  // 2. Steam Workshop SFW allowlist
  WORKSHOP_ID_RE.lastIndex = 0;
  let wm;
  while ((wm = WORKSHOP_ID_RE.exec(text)) !== null) {
    const id = wm[1];
    if (!SFW_WORKSHOP_ALLOWLIST.has(id)) {
      errors.push({
        file: displayPath,
        line: lineNumberAt(text, wm.index),
        rule: 'unvetted-workshop-id',
        desc: `Steam Workshop ID (${id}) is outside SFW everyone-only allowlist`,
      });
    }
  }

  // 3. Red Line 10, supply-chain command & verified-metrics rules (repo authored files)
  if (!isSwarm && !isThirdPartyCatalogData(relPosix)) {
    const isUpstreamBundle = UPSTREAM_BUNDLE_REL_PATHS.has(relPosix);

    for (const rule of REDLINE_COPY_RULES) {
      if (isUpstreamBundle && !rule.applyToUpstreamBundles) continue;
      rule.re.lastIndex = 0;
      let m;
      while ((m = rule.re.exec(text)) !== null) {
        errors.push({
          file: displayPath,
          line: lineNumberAt(text, m.index),
          rule: rule.id,
          desc: rule.desc,
        });
        if (errors.length >= 25) break;
      }
    }

    if (!isUpstreamBundle) {
      const isShowcaseServer = relPosix === 'assets/showcase/showcase-server.mjs';
      const masked = maskSameLength(text, isShowcaseServer ? SHOWCASE_MASK_RE : PROTOCOL_MASK_RE);

      SIDECAR_PANEL_RE.lastIndex = 0;
      let pm;
      while ((pm = SIDECAR_PANEL_RE.exec(masked)) !== null) {
        errors.push({
          file: displayPath,
          line: lineNumberAt(text, pm.index),
          rule: 'redline-legacy-panel-label',
          desc: 'Red Line 10: viewer-facing legacy panel wording is forbidden (use Sidebar 侧边栏)',
        });
        if (errors.length >= 25) break;
      }

      // Mask panel-phrase hits so a single occurrence is not double-reported
      const maskedAfterPanel = maskSameLength(masked, SIDECAR_PANEL_RE);
      STANDALONE_SIDECAR_RE.lastIndex = 0;
      let sm;
      while ((sm = STANDALONE_SIDECAR_RE.exec(maskedAfterPanel)) !== null) {
        errors.push({
          file: displayPath,
          line: lineNumberAt(text, sm.index),
          rule: 'redline-standalone-legacy-term',
          desc: 'Red Line 10: standalone legacy term outside allowlisted protocol tokens is forbidden',
        });
        if (errors.length >= 25) break;
      }
    }
  }

  return { errors, warnings };
}

function main() {
  const args = new Set(process.argv.slice(2));
  const repoOnly = args.has('--repo-only');

  const repoFiles = walkTextFiles(PROJECT_ROOT);
  const swarmFiles = !repoOnly && existsSync(SWARM_ROOT) ? walkTextFiles(SWARM_ROOT) : [];

  const allErrors = [];
  const allWarnings = [];

  for (const f of repoFiles) {
    const relPosix = relative(PROJECT_ROOT, f).split(sep).join('/');
    const display = `${PROJECT_SLUG}/${relPosix}`;
    const { errors, warnings } = scanFile(f, relPosix, display, { isSwarm: false });
    allErrors.push(...errors);
    allWarnings.push(...warnings);
  }

  for (const f of swarmFiles) {
    const relPosix = relative(SWARM_ROOT, f).split(sep).join('/');
    const display = `swarm/${PROJECT_SLUG}/${relPosix}`;
    const { errors, warnings } = scanFile(f, relPosix, display, { isSwarm: true });
    allErrors.push(...errors);
    allWarnings.push(...warnings);
  }

  console.log(
    `[privacy:check] Scanned ${repoFiles.length} repo file(s) and ${swarmFiles.length} swarm report file(s).`,
  );

  if (allWarnings.length > 0) {
    console.log(`[privacy:check] ${allWarnings.length} non-blocking warning(s).`);
  }

  if (allErrors.length > 0) {
    console.error(`[privacy:check] FAILED with ${allErrors.length} violation(s):`);
    for (const e of allErrors) {
      console.error(`  - ${e.file}:${e.line} [${e.rule}] ${e.desc}`);
    }
    process.exit(1);
  }

  console.log('[privacy:check] PASS — 0 privacy/secret/red-line violations found.');
  process.exit(0);
}

main();
