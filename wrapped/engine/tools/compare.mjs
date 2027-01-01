// node compare.mjs <new output dir> <posted dir>: each file in both, compared.
// Headless Chrome's H.264 encoder repeats itself exactly at 1080×1920 but not at
// 1080×1440, where two runs of the same code differ by about 45 dB PSNR (39 dB on
// the particle-heavy outro). Length, audio codec and capture date should match
// exactly, and so should frame 0, unless the posted file was re-encoded after
// export (2026's held files were, with x264: about 60 dB). Frame 0 under 50 dB
// is a different picture. A PNG should match byte for byte.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const [fresh, posted] = process.argv.slice(2);
// ffmpeg prints PSNR on stderr; the last summary line is the whole file's.
const stderrPsnr = (a, b, graph) => {
    const r = execFileSync('sh', ['-c', `ffmpeg -nostdin -i "$1" -i "$2" -lavfi "$3" -f null - 2>&1 | grep -o 'average:[0-9.a-z]* min:[0-9.a-z]*' | tail -1`, '_', a, b, graph], { encoding: 'utf8' }).trim();
    if (!r) return {};
    const [avg, min] = r.replace(/average:|min:/g, '').split(' ');
    return { avg, min };
};
const probe = (f, what) => execFileSync('ffprobe', ['-v', 'error', ...what, '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();

let worse = 0;
for (const rel of readdirSync(fresh, { recursive: true }).map(String).filter(f => /\.(mp4|png)$/.test(f)).sort()) {
    const a = join(fresh, rel), b = join(posted, rel);
    if (!existsSync(b)) { console.log(`${rel}: not in ${posted}`); continue; }
    if (rel.endsWith('.png')) {
        const same = readFileSync(a).equals(readFileSync(b));
        const { avg } = same ? { avg: 'inf' } : stderrPsnr(a, b, 'psnr');
        console.log(`${rel}: ${same ? 'identical' : `differs, PSNR ${avg}`}`);
        if (!same) worse++;
        continue;
    }
    const dur = [a, b].map(f => probe(f, ['-show_entries', 'format=duration']));
    const audio = [a, b].map(f => probe(f, ['-select_streams', 'a', '-show_entries', 'stream=codec_name']));
    const date = [a, b].map(f => probe(f, ['-show_entries', 'format_tags=com.apple.quicktime.creationdate']) || 'none');
    const f0 = stderrPsnr(a, b, '[0:v]trim=end_frame=1[a];[1:v]trim=end_frame=1[b];[a][b]psnr').avg;
    const all = stderrPsnr(a, b, 'psnr');
    // No PSNR means ffmpeg couldn't compare them (different sizes, say): that's a difference.
    const flags = [dur[0] !== dur[1] && `length ${dur[0]} vs ${dur[1]}`, audio[0] !== audio[1] && `audio ${audio[0]} vs ${audio[1]}`,
        date[0] !== date[1] && `date ${date[0]} vs ${date[1]}`, f0 !== 'inf' && !(Number(f0) >= 50) && `frame 0 PSNR ${f0 ?? 'not comparable'}`,
        all.avg === undefined && 'not comparable'].filter(Boolean);
    if (flags.length) worse++;
    console.log(`${rel}: PSNR ${all.avg} (min ${all.min}), frame 0 ${f0}${flags.length ? '  ≠ ' + flags.join(', ') : ''}`);
}
console.log(`compare: ${worse} file(s) differ beyond encoder noise`);
