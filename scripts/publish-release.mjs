#!/usr/bin/env node
/**
 * Publish `out/agy-market-v231-promo.mp4`, dual Bilibili covers
 * (`covers/cover-16x9.png`, `covers/cover-4x3.png`), and external CC subtitles
 * (`out/agy-market-v231-promo.srt`) to GitHub Releases.
 *
 * Reads configuration centrally from `video.config.json`.
 * Zero `gh` CLI dependency!
 *
 * Authentication (resolved in order, never hardcoded or logged):
 *   1. process.env.GITHUB_TOKEN or process.env.GH_TOKEN
 *   2. Standard `git credential fill` for https://github.com
 *
 * Proxy discovery (optional, never hardcoded):
 *   1. process.env.HTTPS_PROXY / https_proxy / HTTP_PROXY / http_proxy
 *   2. `git config --get https.proxy` / `git config --get http.proxy`
 *
 * Uses `curl` (`curl.exe` on Windows) with `--http1.1 -K -` (stdin config) so
 * tokens and proxy settings NEVER appear in argv or logs.
 *
 * Usage:
 *   node scripts/publish-release.mjs --print-chapters
 *   node scripts/publish-release.mjs --dry-run
 *   node scripts/publish-release.mjs --dry-run --tag=v1.0.0 --ensure-repo
 *   node scripts/publish-release.mjs --ensure-repo --tag=v1.0.0
 */

import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const CURL_BIN = process.platform === 'win32' ? 'curl.exe' : 'curl';

function loadVideoConfig() {
  const cfgPath = path.join(REPO_ROOT, 'video.config.json');
  if (!fs.existsSync(cfgPath)) return {};
  return JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
}

const VIDEO_CONFIG = loadVideoConfig();

const DEFAULT_REPO = VIDEO_CONFIG.release?.repo || 'azwosile/agy-market-v231-promo';
const DEFAULT_TAG = VIDEO_CONFIG.release?.tag || 'v1.0.0';
const DEFAULT_TARGET = VIDEO_CONFIG.release?.targetBranch || 'main';
const DEFAULT_TITLE =
  VIDEO_CONFIG.release?.title ||
  'AGY Market v2.3.1 × Antigravity Update Showcase Video, Covers & Subtitles (v1.0.0)';
const DEFAULT_REPO_DESCRIPTION =
  VIDEO_CONFIG.release?.description ||
  'Bilibili showcase video studio for AGY Market v2.3.1 & Antigravity v2.34–v2.43.1 adaptation';

const INSTALL_CMD = VIDEO_CONFIG.installCommand || 'npx --yes github:azwosile/agy-market';

const RELEASE_ASSET_SPECS = [
  {
    rel: VIDEO_CONFIG.outputMp4 || 'out/agy-market-v231-promo.mp4',
    contentType: 'video/mp4',
    required: true,
  },
  {
    rel: VIDEO_CONFIG.covers?.['16x9'] || 'covers/cover-16x9.png',
    contentType: 'image/png',
    required: true,
  },
  {
    rel: VIDEO_CONFIG.covers?.['4x3'] || 'covers/cover-4x3.png',
    contentType: 'image/png',
    required: true,
  },
  {
    rel: VIDEO_CONFIG.outputSrt || 'out/agy-market-v231-promo.srt',
    contentType: 'application/x-subrip; charset=utf-8',
    required: true,
  },
];

const CHAPTER_LABELS =
  Array.isArray(VIDEO_CONFIG.chapters) && VIDEO_CONFIG.chapters.length === 6
    ? VIDEO_CONFIG.chapters
    : [
        { act: 1, fallbackSec: 0, title: 'Antigravity 近一月更新与 AGY Market v2.3.1' },
        { act: 2, fallbackSec: 14, title: 'Obsidian Aurora 界面与 1,366 款开源目录' },
        { act: 3, fallbackSec: 24, title: '核心亮点：v2.43 原生 /theme 社区主题画廊' },
        { act: 4, fallbackSec: 48, title: '浅色模式、十类能力徽章与 Agent Plugins 1.1' },
        { act: 5, fallbackSec: 66, title: '176 官方防撞、宽屏避让与 Prism v2.6.0 共存' },
        { act: 6, fallbackSec: 86, title: '一键升 v2.3.1、一行 npx 安装与开源仓库' },
      ];

function printHelp() {
  console.log(
    [
      'Usage: node scripts/publish-release.mjs [options]',
      '',
      'Options:',
      `  --tag=<tag>               Release tag (default: ${DEFAULT_TAG})`,
      `  --repo=<owner/repo>       Target GitHub repo (default: ${DEFAULT_REPO})`,
      `  --target=<branch>         Target commitish branch (default: ${DEFAULT_TARGET})`,
      '  --title=<text>            Release display title',
      '  --notes-file=<path>       Custom Markdown release notes file (relative to repo root)',
      '  --description=<text>      Repository description used with --ensure-repo',
      '  --ensure-repo             Check GET /repos/<owner>/<repo>; if 404, POST /user/repos to create it',
      '  --ensure-repo-only        Only ensure the repository exists (skip release creation/upload)',
      '  --dry-run                 Inspect configuration & assets without making network calls',
      '  --print-chapters          Print 6-act Bilibili MM:SS chapter timestamps from audio/timeline.json',
      '  -h, --help                Show this help message',
    ].join('\n'),
  );
}

function parseArgs(argv) {
  const opts = {
    tag: DEFAULT_TAG,
    repo: DEFAULT_REPO,
    target: DEFAULT_TARGET,
    title: DEFAULT_TITLE,
    description: DEFAULT_REPO_DESCRIPTION,
    dryRun: false,
    ensureRepo: false,
    ensureRepoOnly: false,
    printChapters: false,
    notesFile: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const raw = argv[i];
    const eqIdx = raw.indexOf('=');
    const flag = eqIdx === -1 ? raw : raw.slice(0, eqIdx);
    const inlineVal = eqIdx === -1 ? null : raw.slice(eqIdx + 1);

    const readValue = () => {
      if (inlineVal !== null) return inlineVal;
      if (i + 1 < argv.length) return argv[++i];
      throw new Error(`Missing value for flag "${flag}"`);
    };

    if (flag === '--tag') opts.tag = readValue();
    else if (flag === '--repo') opts.repo = readValue();
    else if (flag === '--target') opts.target = readValue();
    else if (flag === '--title') opts.title = readValue();
    else if (flag === '--notes-file') opts.notesFile = readValue();
    else if (flag === '--description') opts.description = readValue();
    else if (flag === '--ensure-repo') opts.ensureRepo = true;
    else if (flag === '--ensure-repo-only') {
      opts.ensureRepo = true;
      opts.ensureRepoOnly = true;
    } else if (flag === '--dry-run') opts.dryRun = true;
    else if (flag === '--print-chapters') opts.printChapters = true;
    else if (flag === '--help' || flag === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown option: ${raw}`);
    }
  }

  return opts;
}

function formatMmSs(totalSec) {
  const clamped = Math.max(0, Math.floor(Number(totalSec) || 0));
  const mm = String(Math.floor(clamped / 60)).padStart(2, '0');
  const ss = String(clamped % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function readTimelineSummary() {
  const timelinePath = path.join(REPO_ROOT, 'audio', 'timeline.json');
  if (!fs.existsSync(timelinePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(timelinePath, 'utf8'));
  } catch {
    return null;
  }
}

function formatChaptersFromTimeline(timeline) {
  const lines = Array.isArray(timeline?.lines) ? timeline.lines : [];
  const acts = Array.isArray(timeline?.acts) ? timeline.acts : [];

  return CHAPTER_LABELS.map((chapter) => {
    let sec = chapter.fallbackSec;
    if (chapter.act === 1) {
      sec = 0;
    } else {
      const actEntry = acts.find(
        (item) =>
          Number(item?.act) === chapter.act ||
          Number(item?.index) === chapter.act ||
          String(item?.id || '').includes(String(chapter.act)),
      );
      if (actEntry && Number.isFinite(Number(actEntry.startSec))) {
        sec = Number(actEntry.startSec);
      } else {
        const firstLine = lines.find((line) => Number(line?.act) === chapter.act);
        if (firstLine && Number.isFinite(Number(firstLine.startSec))) {
          sec = Number(firstLine.startSec);
        }
      }
    }
    return `${formatMmSs(sec)} ${chapter.title}`;
  });
}

function fillGitCredential(input) {
  try {
    const stdout = execFileSync('git', ['credential', 'fill'], {
      input,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
      timeout: 8000,
    });
    for (const line of stdout.split(/\r?\n/)) {
      if (line.startsWith('password=')) {
        const value = line.slice('password='.length).trim();
        if (value) return value;
      }
    }
  } catch {
    // Credential helper unavailable or non-interactive.
  }
  return '';
}

function resolveGitHubToken(repoSlug) {
  const envToken = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
  if (envToken) return { token: envToken, source: 'env' };

  const hostOnly = fillGitCredential('protocol=https\nhost=github.com\n\n');
  if (hostOnly) return { token: hostOnly, source: 'git-credential' };

  const repoScoped = fillGitCredential(`protocol=https\nhost=github.com\npath=${repoSlug}.git\n\n`);
  if (repoScoped) return { token: repoScoped, source: 'git-credential' };

  return { token: '', source: 'none' };
}

function resolveProxyUrl() {
  const envProxy = (
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    ''
  ).trim();
  if (envProxy) return envProxy;

  for (const key of ['https.proxy', 'http.proxy']) {
    try {
      const val = execFileSync('git', ['config', '--get', key], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 4000,
      }).trim();
      if (val) return val;
    } catch {
      // Proxy key not configured.
    }
  }
  return '';
}

function collectAssets({ allowMissing = false } = {}) {
  const assets = [];
  const missing = [];

  for (const spec of RELEASE_ASSET_SPECS) {
    const absPath = path.join(REPO_ROOT, spec.rel);
    if (!fs.existsSync(absPath)) {
      if (allowMissing) {
        missing.push(spec.rel);
        assets.push({
          name: path.basename(absPath),
          absPath,
          rel: spec.rel,
          size: 0,
          contentType: spec.contentType,
          exists: false,
        });
        continue;
      }
      if (spec.required) {
        throw new Error(`Missing required release asset: ${spec.rel}`);
      }
      continue;
    }

    const stat = fs.statSync(absPath);
    if (!stat.isFile() || stat.size === 0) {
      if (allowMissing) {
        missing.push(spec.rel);
        assets.push({
          name: path.basename(absPath),
          absPath,
          rel: spec.rel,
          size: 0,
          contentType: spec.contentType,
          exists: false,
        });
        continue;
      }
      throw new Error(`Release asset is empty or invalid: ${spec.rel}`);
    }

    assets.push({
      name: path.basename(absPath),
      absPath,
      rel: spec.rel,
      size: stat.size,
      contentType: spec.contentType,
      exists: true,
    });
  }

  return { assets, missing };
}

function buildDefaultReleaseNotes(assets, timeline, repoSlug) {
  const totalSec = Number(timeline?.totalDurationSec);
  const totalFrames = Number(timeline?.totalFrames);
  const targetVersion = VIDEO_CONFIG.targetVersion || 'v2.3.1';
  const prismVersion = VIDEO_CONFIG.prismVersion || 'v2.6.0';
  const agyRange = VIDEO_CONFIG.antigravityVersionRange || 'v2.34.0–v2.43.1';
  const ttsModel = VIDEO_CONFIG.tts?.model || 's3-pro-free';
  const bgmCredits = VIDEO_CONFIG.bgmCredits || 'MIMI (mimi_music) - マシュマリー / Mashmary (Off Vocal)';
  const m = VIDEO_CONFIG.metrics || {};
  const totalPlugins = Number(m.totalPlugins || 1366).toLocaleString('en-US');
  const nativeThemes = Number(m.nativeTheme || 127);
  const nativeWallpapers = Number(m.nativeThemeWallpapers || 125);
  const mcpApps = Number(m.mcpApp || 63);
  const officialSlugs = Number(m.officialReservedSlugs || 176);
  const clearancePx = Number(m.maximizedBottomClearancePx || 124);

  const marketRepo = VIDEO_CONFIG.repos?.market || 'https://github.com/azwosile/agy-market';
  const catalogRepo = VIDEO_CONFIG.repos?.catalog || 'https://github.com/azwosile/agy-market-catalog';
  const prismRepo = VIDEO_CONFIG.repos?.prism || 'https://github.com/azwosile/agy-wallpaper-prism';
  const studioRepo = `https://github.com/${repoSlug}`;

  const specLine =
    Number.isFinite(totalSec) && totalSec > 0
      ? `\`1920×1080 @ 60fps\` (\`${totalSec.toFixed(2)}s\` / \`${Number.isFinite(totalFrames) ? totalFrames.toLocaleString('en-US') : Math.round(totalSec * 60).toLocaleString('en-US')}\` frames), \`H.264 High@4.2\` (\`yuv420p\`, \`bt709\`, \`+faststart\`) + \`48kHz\` AAC-LC stereo (\`192kbps\`, \`-14.0 LUFS\`).`
      : '`1920×1080 @ 60fps`, `H.264 High@4.2` (`yuv420p`, `bt709`, `+faststart`) + `48kHz` AAC-LC stereo (`192kbps`, `-14.0 LUFS`).';

  const chapters = formatChaptersFromTimeline(timeline);

  const lines = [
    `## AGY Market (\`${targetVersion}\`) × Antigravity (${agyRange}) — Showcase Video, Covers & Subtitles`,
    '',
    `- **AGY Market Client (\`agy-market\`)**: ${marketRepo}`,
    `- **Live Plugin Catalog (\`agy-market-catalog\`)**: ${catalogRepo}`,
    `- **Wallpaper Prism (\`agy-wallpaper-prism\`, ${prismVersion})**: ${prismRepo}`,
    `- **Video Studio Repository**: ${studioRepo}`,
    `- **Bilibili Publishing Guide · 投稿指南**: [\`docs/bilibili-publish-guide.md\`](${studioRepo}/blob/main/docs/bilibili-publish-guide.md)`,
    `- **Storyboard & Architecture · 分镜蓝图**: [\`docs/storyboard.md\`](${studioRepo}/blob/main/docs/storyboard.md)`,
    '',
    '### Included Assets · 包含资产',
    ...assets.map((a) => {
      const sizeText = a.exists ? `${(a.size / (1024 * 1024)).toFixed(2)} MB` : 'pending render';
      return `- \`${a.name}\` (${sizeText}, \`${a.contentType}\`)`;
    }),
    '',
    '### Highlights & Verified Metrics · 核心内容与核验数据',
    `- **Master Specs**: ${specLine}`,
    `- **Live Catalog & UI**: Authentic \`AGY Market ${targetVersion}\` Sidebar Panel with Obsidian Aurora glass UI and **${totalPlugins}** indexed plugins (**${nativeThemes}** native \`/theme\` packs / **${nativeWallpapers}** with wallpapers, **${mcpApps}** MCP Apps, 10 capability badge categories).`,
    `- **Host Safety & Layout**: Dual-end **${officialSlugs}** official reserved slug collision protection, localized Chinese host-review guidance, and **${clearancePx}px** maximized 3-column clearance for Floating Composer, plus a live \`Wallpaper Prism ${prismVersion}\` \`/hub\` coexistence cameo.`,
    `- **Voiceover & Music**: Fish Audio \`${ttsModel}\` Mandarin narration (AI-generated voiceover disclosed for Bilibili compliance) mastered over \`${bgmCredits}\` with 48kHz procedural UI sound effects.`,
    '- **Dual Covers & CC Subtitles**: Independently composed `16:9` (`1920×1080`) and `4:3` (`1600×1200`) covers plus auto-synced UTF-8 `.srt` subtitles.',
    '',
    '### 6-Act Chapters · 分章节时间戳',
    '```text',
    ...chapters,
    '```',
    '',
    '### Quick Install AGY Market · 一行安装插件市场',
    '```bash',
    INSTALL_CMD,
    '```',
    '',
    '> Independent community open-source project; not affiliated with or endorsed by Google LLC.',
  ];
  return lines.join('\n');
}

function escapeCurlConfigValue(val) {
  return String(val).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '');
}

function curlRequest({
  url,
  token,
  proxy,
  method = 'GET',
  headers = {},
  jsonBody = null,
  uploadFilePath = null,
  maxTimeSec = 120,
}) {
  return new Promise((resolve, reject) => {
    const marker = '__HTTP_STATUS__:';
    const args = [
      '--silent',
      '--show-error',
      '--http1.1',
      '--connect-timeout',
      '30',
      '--max-time',
      String(maxTimeSec),
      '--retry',
      '2',
      '--retry-delay',
      '3',
      '-X',
      method,
      '-K',
      '-',
      '-w',
      `\n${marker}%{http_code}`,
      url,
    ];

    const configLines = [
      'header = "Accept: application/vnd.github+json"',
      'header = "X-GitHub-Api-Version: 2022-11-28"',
      'header = "User-Agent: agy-market-v231-promo-publisher/1.0"',
      `header = "Authorization: Bearer ${escapeCurlConfigValue(token)}"`,
    ];

    if (proxy) {
      configLines.push(`proxy = "${escapeCurlConfigValue(proxy)}"`);
    }

    for (const [k, v] of Object.entries(headers)) {
      configLines.push(`header = "${escapeCurlConfigValue(k)}: ${escapeCurlConfigValue(v)}"`);
    }

    if (uploadFilePath) {
      args.splice(args.length - 1, 0, '--data-binary', `@${uploadFilePath}`);
    } else if (jsonBody !== null) {
      configLines.push('header = "Content-Type: application/json"');
      args.splice(args.length - 1, 0, '--data-raw', JSON.stringify(jsonBody));
    }

    const child = spawn(CURL_BIN, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const outChunks = [];
    const errChunks = [];
    child.stdout.on('data', (chunk) => outChunks.push(chunk));
    child.stderr.on('data', (chunk) => errChunks.push(chunk));
    child.on('error', (err) => reject(new Error(`curl spawn failed: ${err.message}`)));
    child.on('close', (code) => {
      const stdout = Buffer.concat(outChunks).toString('utf8');
      const stderr = Buffer.concat(errChunks).toString('utf8').trim();
      if (code !== 0) {
        reject(new Error(`curl exited ${code}: ${stderr || 'network error'}`));
        return;
      }
      const idx = stdout.lastIndexOf(marker);
      if (idx === -1) {
        reject(new Error('Unexpected curl response (missing HTTP status marker)'));
        return;
      }
      const text = stdout.slice(0, idx).trim();
      const status = Number.parseInt(stdout.slice(idx + marker.length).trim(), 10) || 0;
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      resolve({ ok: status >= 200 && status < 300, status, json, text });
    });

    child.stdin.end(`${configLines.join('\n')}\n`);
  });
}

async function ensureRepository({ owner, repo, description, token, proxy }) {
  const repoUrl = `https://api.github.com/repos/${owner}/${repo}`;
  const checkRes = await curlRequest({ url: repoUrl, token, proxy, method: 'GET' });

  if (checkRes.ok && checkRes.json?.full_name) {
    console.log(`Repository ${checkRes.json.full_name} already exists (${checkRes.json.html_url}).`);
    return { created: false, repo: checkRes.json };
  }

  if (checkRes.status !== 404) {
    throw new Error(
      `Failed to check repository ${owner}/${repo} (${checkRes.status}): ${checkRes.json?.message || checkRes.text}`,
    );
  }

  console.log(`Repository ${owner}/${repo} not found (404); creating via POST /user/repos...`);
  const createPayload = {
    name: repo,
    description,
    private: false,
    has_issues: true,
  };
  const createRes = await curlRequest({
    url: 'https://api.github.com/user/repos',
    token,
    proxy,
    method: 'POST',
    jsonBody: createPayload,
  });

  if (!createRes.ok) {
    throw new Error(
      `Failed to create repository ${owner}/${repo} (${createRes.status}): ${createRes.json?.message || createRes.text}`,
    );
  }

  console.log(`Created repository ${createRes.json.full_name} (${createRes.json.html_url}).`);
  return { created: true, repo: createRes.json };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const timeline = readTimelineSummary();

  if (opts.printChapters) {
    const chapterLines = formatChaptersFromTimeline(timeline);
    const sourceLabel = timeline ? 'audio/timeline.json' : 'video.config.json fallback targets';
    console.log(`# Bilibili Chapters (source: ${sourceLabel})`);
    console.log(chapterLines.join('\n'));
    return;
  }

  const parts = opts.repo.split('/');
  const owner = parts[0];
  const repo = parts[1];
  if (parts.length !== 2 || !owner || !repo) {
    throw new Error(`Invalid --repo value "${opts.repo}". Expected "owner/repo".`);
  }

  const { assets, missing } = collectAssets({ allowMissing: opts.dryRun || opts.ensureRepoOnly });
  const releaseBody = opts.notesFile
    ? fs.readFileSync(path.resolve(REPO_ROOT, opts.notesFile), 'utf8')
    : buildDefaultReleaseNotes(assets, timeline, opts.repo);

  if (opts.dryRun) {
    const proxyConfigured = Boolean(resolveProxyUrl());
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          configSlug: VIDEO_CONFIG.projectSlug || 'agy-market-v231-promo',
          repo: opts.repo,
          tag: opts.tag,
          target: opts.target,
          title: opts.title,
          installCommand: INSTALL_CMD,
          ensureRepo: opts.ensureRepo,
          ensureRepoOnly: opts.ensureRepoOnly,
          ensureRepoPayload: opts.ensureRepo
            ? {
                name: repo,
                description: opts.description,
                private: false,
                has_issues: true,
              }
            : null,
          curlBin: CURL_BIN,
          authMode: 'stdin-curl-config (-K -)',
          proxyConfigured,
          assets: assets.map((a) => ({
            rel: a.rel,
            name: a.name,
            exists: a.exists,
            sizeBytes: a.size,
            contentType: a.contentType,
          })),
          missingAssets: missing,
          releaseNotesBytes: Buffer.byteLength(releaseBody, 'utf8'),
        },
        null,
        2,
      ),
    );
    return;
  }

  const { token, source } = resolveGitHubToken(opts.repo);
  if (!token) {
    console.error(
      [
        'GitHub API authentication token not found in GITHUB_TOKEN, GH_TOKEN, or git credential store.',
        `Run one of the following to publish Release ${opts.tag}:`,
        '  $env:GITHUB_TOKEN = "<your-github-token-with-repo-scope>"',
        `  node scripts/publish-release.mjs --ensure-repo --tag=${opts.tag}`,
      ].join('\n'),
    );
    process.exit(1);
  }

  const proxy = resolveProxyUrl();
  console.log(
    `Authenticated via ${source} for ${opts.repo} (tag ${opts.tag}${proxy ? ', using configured proxy' : ''}).`,
  );

  let ensuredRepoResult = null;
  if (opts.ensureRepo) {
    ensuredRepoResult = await ensureRepository({
      owner,
      repo,
      description: opts.description,
      token,
      proxy,
    });
    if (opts.ensureRepoOnly) {
      console.log(
        JSON.stringify(
          {
            status: ensuredRepoResult.created ? 'repo-created' : 'repo-exists',
            repo: ensuredRepoResult.repo.full_name,
            htmlUrl: ensuredRepoResult.repo.html_url,
          },
          null,
          2,
        ),
      );
      return;
    }
  }

  const apiBase = `https://api.github.com/repos/${owner}/${repo}`;
  const getRes = await curlRequest({
    url: `${apiBase}/releases/tags/${encodeURIComponent(opts.tag)}`,
    token,
    proxy,
  });

  let release;
  if (getRes.ok && getRes.json?.id) {
    console.log(`Found existing release ${opts.tag} (id=${getRes.json.id}); updating metadata...`);
    const patchRes = await curlRequest({
      url: `${apiBase}/releases/${getRes.json.id}`,
      token,
      proxy,
      method: 'PATCH',
      jsonBody: {
        name: opts.title,
        body: releaseBody,
        draft: false,
        prerelease: false,
      },
    });
    if (!patchRes.ok) {
      throw new Error(`Failed to update release (${patchRes.status}): ${patchRes.json?.message || patchRes.text}`);
    }
    release = patchRes.json;
  } else if (getRes.status === 404) {
    console.log(`Creating release ${opts.tag} on ${opts.repo}...`);
    const createRes = await curlRequest({
      url: `${apiBase}/releases`,
      token,
      proxy,
      method: 'POST',
      jsonBody: {
        tag_name: opts.tag,
        target_commitish: opts.target,
        name: opts.title,
        body: releaseBody,
        draft: false,
        prerelease: false,
      },
    });
    if (!createRes.ok) {
      throw new Error(`Failed to create release (${createRes.status}): ${createRes.json?.message || createRes.text}`);
    }
    release = createRes.json;
  } else {
    throw new Error(`Failed to query release (${getRes.status}): ${getRes.json?.message || getRes.text}`);
  }

  const existingAssets = Array.isArray(release.assets) ? release.assets : [];
  const uploaded = [];

  for (const asset of assets) {
    const dup = existingAssets.find((item) => item.name === asset.name);
    if (dup) {
      console.log(`Replacing existing asset ${asset.name} (id=${dup.id}, state=${dup.state || 'unknown'})...`);
      const delRes = await curlRequest({
        url: `${apiBase}/releases/assets/${dup.id}`,
        token,
        proxy,
        method: 'DELETE',
      });
      if (!delRes.ok && delRes.status !== 404) {
        throw new Error(`Failed to delete old asset ${asset.name} (${delRes.status})`);
      }
    }

    const uploadUrl = `https://uploads.github.com/repos/${owner}/${repo}/releases/${release.id}/assets?name=${encodeURIComponent(asset.name)}`;
    console.log(`Uploading ${asset.name} (${(asset.size / (1024 * 1024)).toFixed(2)} MB)...`);
    const upRes = await curlRequest({
      url: uploadUrl,
      token,
      proxy,
      method: 'POST',
      headers: {
        'Content-Type': asset.contentType,
      },
      uploadFilePath: asset.absPath,
      maxTimeSec: 900,
    });
    if (!upRes.ok) {
      throw new Error(`Failed to upload ${asset.name} (${upRes.status}): ${upRes.json?.message || upRes.text}`);
    }
    uploaded.push({
      name: upRes.json.name,
      sizeBytes: upRes.json.size,
      downloadUrl: upRes.json.browser_download_url,
    });
  }

  console.log(
    JSON.stringify(
      {
        status: 'published',
        repo: opts.repo,
        repoCreated: Boolean(ensuredRepoResult?.created),
        tag: release.tag_name,
        releaseUrl: release.html_url,
        assets: uploaded,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(`publish-release error: ${err.message}`);
  process.exit(1);
});
