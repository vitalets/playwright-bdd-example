/**
 * Prepares a recorded presentation video for sharing, in place:
 * - Joins the videos of the tabs opened while recording: playwright-cli's `video-start <video>.webm` records each new
 *   tab to `<video>-1.webm`, `<video>-2.webm`, … next to it. All of them end at `video-stop`, so a tab opened when
 *   the first video was at `t` is that much shorter: each video is played until the next tab opened, then the next
 *   one, in order. That holds while every tab stays open until the end. The joined video replaces `<video>.webm`, and
 *   the tabs' videos are deleted.
 * - Shortens still stretches: while the agent thinks between its commands, the recording shows a still page for as
 *   long as it takes. Every still stretch longer than MAX_STILL_S is cut to its first MAX_STILL_S, which keeps the
 *   presenter helpers' deliberate pauses (e.g. a caption hold) intact. A still start of the video (the loaded page
 *   while the agent prepares its first command) is cut to START_STILL_S, and a still end (the last page while the
 *   agent stops the recording) to END_STILL_S. When that would make the video less than
 *   MIN_SAVED_S shorter, it isn't worth re-encoding for.
 * - With `--max-mb`, fits the video into that size limit (e.g. an attachment limit: GitHub allows 10 MB on free
 *   plans, 100 MB on paid ones) by re-encoding it at a lower bitrate. No limit without it.
 * - Converts it to `--format`: `mp4` by default (H.264, which plays nearly everywhere, e.g. Jira previews it, unlike
 *   Playwright's WebM), or `webm` to keep it WebM. A converted video is written next to the original, with the new
 *   extension, and the original is deleted. The output path is the first thing the script prints.
 * Self-contained (Node built-ins and FFmpeg on the PATH), so it runs with plain Node and no install:
 *
 *   node post-process.mjs <video.webm> [--max-mb <MB>] [--format mp4|webm]
 *
 * Uses `ffmpeg` from PATH, not Playwright's bundled build, which lacks the filters this needs.
 * Run it once per video: the re-encode smooths small motion, so a second run would find and cut new stills.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const MAX_STILL_S = 3;
// Shorter at the start: the first helper call already pauses to let viewers take in the page.
const START_STILL_S = 1.5;
// Motion before this counts as part of the start still (see parseStills); must stay below START_STILL_S.
const START_SETTLE_S = 1;
// Shorter at the end: the last helper call already held its result, the rest is the agent stopping the recording.
const END_STILL_S = 1;
const MIN_SAVED_S = 2;
/**
 * How to encode each output format, tuned for speed on CI runners: the codec, constant quality (used unless the
 * size limit needs a bitrate), and the arguments for a target bitrate in kbit/s.
 * @type {Record<string, { codec: string[]; quality: string[]; bitrate: (kbps: number) => string[] }>}
 */
const FORMATS = {
  // H.264 in yuv420p for the widest player support; faststart lets it play while it downloads. The scale filter
  // (see videoFilter) keeps the size even, which yuv420p needs.
  mp4: {
    codec: ['-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
    quality: ['-crf', '23'],
    bitrate: (kbps) => ['-b:v', `${kbps}k`, '-maxrate', `${kbps}k`, '-bufsize', `${2 * kbps}k`],
  },
  // VP9 like Playwright's recordings.
  webm: {
    codec: ['-c:v', 'libvpx-vp9', '-row-mt', '1', '-deadline', 'realtime', '-cpu-used', '8'],
    quality: ['-crf', '36', '-b:v', '0'],
    bitrate: (kbps) => ['-b:v', `${kbps}k`, '-minrate', `${kbps}k`, '-maxrate', `${kbps}k`],
  },
};
// Share of the size limit to aim for, a margin for the encoder's inaccuracy.
const SIZE_TARGET = 0.85;
// Bitrate encodes to try for the size limit: the encoder can miss the asked bitrate (VP9's realtime mode overshoots
// it by 1.5-2.5x on these recordings), so each retry scales it by how far the last one missed.
const SIZE_ATTEMPTS = 4;

/**
 * A still stretch from start to end (undefined = to the end of the video), and how much of it to keep.
 * @typedef {{ start: number; end?: number; keep: number }} Still
 */

/**
 * What to do with a video: trim its stills, convert it, and how long the result will be.
 * @typedef {{ trim: boolean; convert: boolean; saved: number; outDuration?: number }} Work
 */

/** @typedef {(rate: string[]) => number} Encode Encodes the video with the given rate arguments, returns its size. */

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { file, ...options } = parseCliArgs();
  console.log(main(file, options));
}

/**
 * Trims the video, fits it into `maxMb`, if given, and converts it to `format`. Returns what it did, starting with
 * the output path.
 * @param {string} file
 * @param {{ maxMb?: number; format?: 'mp4' | 'webm' }} [options]
 */
export function main(file, { maxMb, format = 'mp4' } = {}) {
  const joined = joinTabs(file);
  const out = outputPath(file, format);
  const maxBytes = sizeLimit(maxMb);
  const { stills, duration } = findStills(file);
  const work = planWork({ file, out, maxMb, stills, duration });
  if (typeof work === 'string') return `${file}: ${joined ? `joined ${joined} tabs; ` : ''}${work}`;
  // Written next to the output and renamed, so a failed encode leaves the original in place.
  const tmp = `${out}.trimmed.${format}`;
  const encode = createEncoder(file, tmp, videoFilter(work.trim ? stills : undefined, format), format);
  const { size, reencoded } = encodeToFit(encode, format, maxBytes, work);
  replaceOriginal(file, tmp, out);
  return summarize({ out, format, maxMb, maxBytes, stills, work, size, reencoded, joined });
}

/**
 * The videos of the tabs opened while recording `file`, in order: `<name>-1.<ext>`, `<name>-2.<ext>`, …
 * @param {string} file
 */
function tabVideos(file) {
  const [, base = file, ext = ''] = /^(.*?)(\.[^./\\]+)?$/.exec(file) ?? [];
  const videos = [];
  for (let n = 1; fs.existsSync(`${base}-${n}${ext}`); n++) videos.push(`${base}-${n}${ext}`);
  return videos;
}

/**
 * Joins the tabs' videos into `file` (see the file's description). Returns how many videos were joined, 0 when the
 * recording had one tab.
 * @param {string} file
 */
function joinTabs(file) {
  const tabs = tabVideos(file);
  if (!tabs.length) return 0;
  const videos = [file, ...tabs];
  const infos = videos.map(videoInfo);
  const first = infos[0];
  const starts = infos.map(({ duration }) => first.duration - duration);
  starts.forEach((start, i) => {
    if (i && start < starts[i - 1])
      throw new Error(`${videos[i]} is longer than the video before it: was a tab closed before video-stop?`);
  });
  const parts = infos.map(
    (_, i) =>
      `[${i}:v]${i < infos.length - 1 ? `trim=duration=${(starts[i + 1] - starts[i]).toFixed(3)},` : ''}` +
      `setpts=PTS-STARTPTS,scale=${first.width}:${first.height},setsar=1[v${i}]`,
  );
  const filter = `${parts.join(';')};${infos.map((_, i) => `[v${i}]`).join('')}concat=n=${infos.length}:v=1:a=0[out]`;
  const tmp = `${file}.joined.webm`;
  execFileSync(
    'ffmpeg',
    [
      ...['-hide_banner', '-loglevel', 'error', '-y', ...videos.flatMap((video) => ['-i', video])],
      ...['-filter_complex', filter, '-map', '[out]', ...FORMATS.webm.codec, '-crf', '24', '-b:v', '0', tmp],
    ],
    { stdio: 'inherit' },
  );
  fs.renameSync(tmp, file);
  for (const tab of tabs) fs.rmSync(tab);
  return videos.length;
}

/**
 * The video's duration in seconds and its frame size, from ffmpeg's input info.
 * @param {string} file
 */
function videoInfo(file) {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-i', file], { encoding: 'utf8' });
  const duration = parseDuration(stderr);
  const [, width, height] = /Video: .*?, (\d+)x(\d+)/.exec(stderr) ?? [];
  if (duration === undefined || !width) throw new Error(`can't read the duration and size of ${file}:\n${stderr}`);
  return { duration, width: Number(width), height: Number(height) };
}

/** @returns {{ file: string; maxMb?: number; format: 'mp4' | 'webm' }} */
function parseCliArgs() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { 'max-mb': { type: 'string' }, format: { type: 'string', default: 'mp4' } },
  });
  const maxMb = values['max-mb'] === undefined ? undefined : Number(values['max-mb']);
  const { format } = values;
  const [file] = positionals;
  if (
    !file ||
    positionals.length > 1 ||
    (maxMb !== undefined && !(maxMb > 0)) ||
    !(format === 'mp4' || format === 'webm')
  ) {
    console.error('Usage: node post-process.mjs <video.webm> [--max-mb <MB>] [--format mp4|webm]');
    process.exit(1);
  }
  return { file, maxMb, format };
}

/**
 * The video's path with the format's extension.
 * @param {string} file
 * @param {string} format
 */
function outputPath(file, format) {
  return `${file.replace(/\.[^./\\]+$/, '')}.${format}`;
}

/**
 * The size limit in bytes, Infinity without one.
 * @param {number | undefined} maxMb
 */
function sizeLimit(maxMb) {
  return maxMb === undefined ? Infinity : maxMb * 1024 * 1024;
}

/**
 * mpdecimate drops the frames that barely differ from the last kept one, so the gaps between kept frames are the
 * still stretches. It compares 8x8 blocks, which tells real motion (the pointer, a selection, a caption: strong
 * changes in a few blocks) from the encoder's faint whole-frame changes (e.g. its quality ramp-up after a
 * keyframe), which a whole-frame average like freezedetect's mistakes for motion and splits a still in two.
 * Comparing with the last kept frame, not the previous one, still catches slow fades as motion.
 * @param {string} file
 */
function findStills(file) {
  const { stderr, status } = spawnSync(
    'ffmpeg',
    [
      ...['-hide_banner', '-nostats', '-i', file],
      ...['-vf', 'mpdecimate,showinfo', '-map', '0:v:0', '-f', 'null', '-'],
    ],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 },
  );
  if (status !== 0) throw new Error(`ffmpeg mpdecimate failed on ${file}:\n${stderr}`);
  return parseStills(stderr);
}

/**
 * The still stretches longer than what's kept of them, and the video's duration, from the stderr of an
 * `mpdecimate,showinfo` run (see findStills).
 * @param {string} stderr
 */
export function parseStills(stderr) {
  const duration = parseDuration(stderr);
  return { stills: stillsBetween(parseKeptFrames(stderr), duration), duration };
}

/**
 * Timestamps of the frames mpdecimate kept, i.e. where the video moves.
 * @param {string} stderr
 */
function parseKeptFrames(stderr) {
  // The encoder can still make block-level changes in the first second after the first keyframe, which would split
  // the start still. Ignoring them is safe: the first START_STILL_S are always kept, with any real motion in them.
  return [...stderr.matchAll(/\[Parsed_showinfo.*? pts_time:([\d.]+)/g)]
    .map(([, t]) => Number(t))
    .filter((t, i) => i === 0 || t >= START_SETTLE_S);
}

/**
 * The video's duration in seconds from ffmpeg's input info, or undefined when it isn't known.
 * @param {string} stderr
 */
function parseDuration(stderr) {
  const [, h, m, s] = /Duration: (\d+):(\d+):([\d.]+)/.exec(stderr) ?? [];
  return s === undefined ? undefined : Number(h) * 3600 + Number(m) * 60 + Number(s);
}

/**
 * The gaps between kept frames that last longer than what's kept of them.
 * @param {number[]} kept
 * @param {number | undefined} duration
 */
function stillsBetween(kept, duration) {
  /** @type {Still[]} */
  const stills = [];
  kept.forEach((start, i) => {
    const end = kept[i + 1];
    const keep = i === 0 ? START_STILL_S : end === undefined ? END_STILL_S : MAX_STILL_S;
    if ((end ?? duration ?? Infinity) - start > keep) stills.push({ start, end, keep });
  });
  return stills;
}

/**
 * Decides what's worth doing with the video. Returns why it's left as is when nothing is.
 * @param {{ file: string; out: string; maxMb?: number; stills: Still[]; duration?: number }} video
 * @returns {Work | string}
 */
function planWork({ file, out, maxMb, stills, duration }) {
  const convert = out !== file;
  const saved = savedSeconds(stills, duration);
  const trim = saved >= MIN_SAVED_S;
  const tooLarge = fs.statSync(file).size > sizeLimit(maxMb);
  if (!trim && !tooLarge && !convert) return `would save only ${saved.toFixed(1)}s, left as is`;
  const outDuration = duration === undefined ? undefined : duration - (trim ? saved : 0);
  if (!trim && !convert && !outDuration) return `over ${maxMb} MB, but its duration is unknown: left as is`;
  return { trim, convert, saved, outDuration };
}

/**
 * Seconds the trim would save. A still that lasts to the end is measured to the video's end; with an unknown
 * duration it counts as worth it.
 * @param {Still[]} stills
 * @param {number | undefined} duration
 */
export function savedSeconds(stills, duration) {
  return stills.reduce((sum, { start, end, keep }) => sum + (end ?? duration ?? Infinity) - start - keep, 0);
}

/**
 * The ffmpeg filter graph: the trim of the stills, if given, and for MP4 an even size, which yuv420p needs.
 * @param {Still[] | undefined} stills
 * @param {string} format
 */
function videoFilter(stills, format) {
  const filter = stills ? trimFilter(stills) : '[0:v]null[out]';
  if (format !== 'mp4') return filter;
  return filter.replace(/\[out\]$/, '[even];[even]scale=trunc(iw/2)*2:trunc(ih/2)*2[out]');
}

/**
 * Cuts each kept part with trim and restarts its timestamps, then joins the parts.
 * @param {Still[]} stills
 */
export function trimFilter(stills) {
  /** @type {[number, number | undefined][]} [start, end) of the parts to keep; end undefined = to the end. */
  const keep = [];
  let from = 0;
  for (const still of stills) {
    const { start, end } = still;
    keep.push([from, start + still.keep]);
    from = end ?? Infinity;
  }
  if (from !== Infinity) keep.push([from, undefined]);
  return [
    `[0:v]split=${keep.length}${keep.map((_, i) => `[s${i}]`).join('')}`,
    ...keep.map(
      ([start, end], i) =>
        `[s${i}]trim=start=${start}${end === undefined ? '' : `:end=${end}`},setpts=PTS-STARTPTS[v${i}]`,
    ),
    `${keep.map((_, i) => `[v${i}]`).join('')}concat=n=${keep.length}:v=1:a=0[out]`,
  ].join(';');
}

/**
 * Returns a function that encodes `file` through `filter` into `tmp` in `format`.
 * @param {string} file
 * @param {string} tmp
 * @param {string} filter
 * @param {string} format
 * @returns {Encode}
 */
function createEncoder(file, tmp, filter, format) {
  const { codec } = FORMATS[format];
  return (rate) => {
    execFileSync(
      'ffmpeg',
      [
        ...['-hide_banner', '-loglevel', 'error', '-y', '-i', file],
        ...['-filter_complex', filter, '-map', '[out]', ...codec, ...rate, tmp],
      ],
      { stdio: 'inherit' },
    );
    return fs.statSync(tmp).size;
  };
}

/**
 * Encodes at constant quality, which is usually small enough and looks better than a forced bitrate, then at lower
 * bitrates while it's over `maxBytes`. Only resizing keeps the original's quality and goes straight to the bitrates.
 * @param {Encode} encode
 * @param {string} format
 * @param {number} maxBytes
 * @param {Work} work
 */
function encodeToFit(encode, format, maxBytes, { trim, convert, outDuration }) {
  const { quality, bitrate } = FORMATS[format];
  const size = trim || convert ? encode(quality) : Infinity;
  if (size <= maxBytes || !outDuration) return { size, reencoded: false };
  return { size: encodeAtBitrate(encode, bitrate, maxBytes, outDuration), reencoded: true };
}

/**
 * Encodes at the bitrate that fits `maxBytes` over `duration`, retrying with a lower one while the encoder misses it.
 * Returns the last encode's size.
 * @param {Encode} encode
 * @param {(kbps: number) => string[]} bitrate
 * @param {number} maxBytes
 * @param {number} duration
 */
function encodeAtBitrate(encode, bitrate, maxBytes, duration) {
  const target = maxBytes * SIZE_TARGET;
  let kbps = (target * 8) / duration / 1000;
  let size = Infinity;
  for (let i = 0; i < SIZE_ATTEMPTS; i++) {
    size = encode(bitrate(Math.max(1, Math.floor(kbps))));
    if (size <= maxBytes) break;
    kbps *= target / size;
  }
  return size;
}

/**
 * Moves the encode to the output path and deletes the original when the output has a new extension. Even when it's
 * still too large, the last (smallest) encode gives the upload the best chance.
 * @param {string} file
 * @param {string} tmp
 * @param {string} out
 */
function replaceOriginal(file, tmp, out) {
  fs.renameSync(tmp, out);
  if (out !== file) fs.rmSync(file);
}

/**
 * The output path, what was done, and the resulting size.
 * @param {{ out: string; format: string; maxMb?: number; maxBytes: number; stills: Still[]; work: Work; size: number;
 *   reencoded: boolean; joined: number }} result
 */
function summarize({ out, format, maxMb, maxBytes, stills, work, size, reencoded, joined }) {
  const saved = work.saved === Infinity ? '?' : work.saved.toFixed(1);
  const what = [
    joined ? `joined ${joined} tabs` : '',
    work.convert ? `converted to ${format.toUpperCase()}` : '',
    work.trim ? `shortened still stretches ${describeStills(stills)} (saved ${saved}s)` : '',
    reencoded ? `re-encoded to fit ${maxMb} MB` : '',
  ].filter(Boolean);
  const mb = (size / 1024 / 1024).toFixed(1);
  return `${out}: ${what.join('; ')}: ${mb} MB${size <= maxBytes ? '' : ', still over the limit'}`;
}

/** @param {Still[]} stills */
function describeStills(stills) {
  return stills
    .map(
      ({ start, end, keep }) => `${start.toFixed(1)}-${end === undefined ? 'end' : `${end.toFixed(1)}s`} to ${keep}s`,
    )
    .join(', ');
}
