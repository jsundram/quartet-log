// Encoding: a slide, or the whole deck, to MP4 (H.264, AAC or Opus) or a PNG,
// rendered frame by frame from the slides' own render(t), so export never
// depends on how fast the preview runs.
'use strict';

const Exporter = (() => {
    // Instagram expects AAC in an MP4. Some browsers report AAC as supported and
    // then fail mid-encode, so a failed AAC run is redone with Opus. One slide
    // makes a story or a post item; the whole deck in one file makes the Reel.
    // o: { canvas, R, ctx, render(slide, t), slides (one or a list), onProgress(k, slide), bitrate, sound, hold }
    async function video(o) {
        o = { ...o, slides: [o.slides].flat() };
        if (!o.sound) return encode(o, null);
        try { return await encode(o, 'aac'); }
        catch (e) { console.warn('AAC audio failed, retrying with Opus:', e.message); return encode(o, 'opus'); }
    }
    async function encode({ canvas, R, ctx, render, slides, onProgress, bitrate, hold = 0 }, acodec) {
        const MB = window.Mediabunny, fps = 30;
        if (!MB || !('VideoEncoder' in window)) throw new Error('This browser cannot encode video (needs WebCodecs: Chrome, Edge or Safari 17+).');
        const size = { width: R.W, height: R.H, bitrate };
        const codec = (await MB.canEncodeVideo('avc', size)) ? 'avc' : (await MB.canEncodeVideo('vp9', size)) ? 'vp9' : null;
        if (!codec) throw new Error('No H.264 or VP9 encoder available here.');
        const mp4 = codec === 'avc';
        const output = new MB.Output({ format: mp4 ? new MB.Mp4OutputFormat({ fastStart: 'in-memory' }) : new MB.WebMOutputFormat(), target: new MB.BufferTarget() });
        const source = new MB.CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 1 });
        output.addVideoTrack(source, { frameRate: fps });
        // Each slide's frame count is whole, so its sound can start on its first frame exactly.
        // A hold (seconds) repeats the last slide's last frame, in silence.
        const own = slides.map(s => Math.round(s.dur * fps));
        const frames = own.map((n, k) => n + (k === slides.length - 1 ? Math.round(hold * fps) : 0)), total = frames.reduce((a, b) => a + b, 0);
        let audio = null;
        if (acodec) {
            if (!mp4) acodec = 'opus';
            if (!(await MB.canEncodeAudio(acodec, { numberOfChannels: 2, sampleRate: Sound.SR, bitrate: 160e3 }))) throw new Error(`This browser cannot encode ${acodec} audio.`);
            audio = new MB.AudioBufferSource({ codec: acodec, bitrate: 160e3 });
            output.addAudioTrack(audio);
        }
        await output.start();
        if (audio) {
            const all = new AudioBuffer({ numberOfChannels: 2, sampleRate: Sound.SR, length: Math.round(total / fps * Sound.SR) });
            let at = 0;
            for (let k = 0; k < slides.length; k++) {
                const buf = await Sound.render(slides[k], ctx), start = Math.round(at / fps * Sound.SR);
                for (let c = 0; c < 2; c++) all.copyToChannel(buf.getChannelData(c).subarray(0, all.length - start), c, start);
                at += frames[k];
            }
            await audio.add(all);
        }
        let done = 0;
        for (let k = 0; k < slides.length; k++) {
            for (let f = 0; f < frames[k]; f++) {
                render(slides[k], Math.min(f, own[k] - 1) / fps);
                await source.add(done / fps, 1 / fps);
                onProgress(++done / total, slides[k]);
            }
        }
        await output.finalize();
        return { blob: new Blob([output.target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' }), ext: mp4 ? 'mp4' : 'webm', audio: acodec };
    }

    function png(canvas, render, s) {
        render(s, s.still);
        return new Promise(r => canvas.toBlob(r, 'image/png'));
    }

    return { video, png };
})();
