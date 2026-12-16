"""Render docs/video/explainer.html into an MP4 and a short looping WebP preview.

The page exposes window.__seek(t), so each frame is captured by seeking to its exact time. The output
does not depend on machine speed. Frames are captured by several browser processes in parallel and
encoded with FFmpeg.

    pip install playwright imageio-ffmpeg
    python docs/video/render.py --channel msedge          # or chrome; omit to use Playwright's Chromium

    # re-encode without capturing again (frames kept from an earlier run)
    python docs/video/render.py --channel msedge --from-frames path/to/frames

Needs network access for the web fonts (Inter, JetBrains Mono) and GSAP, which load from CDNs.
"""
import argparse
import math
import os
import pathlib
import shutil
import struct
import subprocess
import sys
import tempfile
import time
import zlib

HERE = pathlib.Path(__file__).resolve().parent
PAGE = (HERE / "explainer.html").as_uri() + "?render"
VIEWPORT = {"width": 1280, "height": 720}


# ----------------------------------------------------------------------------- capture
def open_page(pw, channel, scale):
    browser = pw.chromium.launch(channel=channel, headless=True)
    page = browser.new_page(viewport=VIEWPORT, device_scale_factor=scale)
    page.goto(PAGE, wait_until="load")
    page.wait_for_function("window.__ready === true", timeout=90000)
    return browser, page


def capture_worker(args):
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        browser, page = open_page(pw, args.channel, args.scale)
        try:
            for i in range(args.worker, args.frames, args.of):
                page.evaluate("t => window.__seek(t)", i / args.fps)
                page.screenshot(path=str(pathlib.Path(args.frames_dir) / f"f{i:05d}.png"))
        finally:
            browser.close()


def probe(args):
    from playwright.sync_api import sync_playwright

    with sync_playwright() as pw:
        browser, page = open_page(pw, args.channel, 1)
        try:
            return page.evaluate("() => ({ d: window.__duration, chapters: window.__chapters, marks: window.__marks })")
        finally:
            browser.close()


# ----------------------------------------------------------------------------- encode
def ffmpeg_exe(path):
    if path:
        return path
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        found = shutil.which("ffmpeg")
        if not found:
            sys.exit("FFmpeg not found: run `pip install imageio-ffmpeg` or put ffmpeg on PATH.")
        return found


def encode_mp4(ff, frames_dir, args):
    cmd = [
        ff, "-y", "-v", "error", "-stats", "-framerate", str(args.fps), "-i", str(frames_dir / "f%05d.png"),
        "-frames:v", str(args.frames),
        "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
        "-c:v", "libx264", "-preset", "slow", "-tune", "animation", "-crf", str(args.crf), "-profile:v", "high",
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
        "-movflags", "+faststart", "-an", args.out,
    ]
    subprocess.run(cmd, check=True)


def write_png(path, w, h, color_type, raw):
    """Minimal PNG writer (8-bit gray = type 0, RGBA = type 6) so the preview needs no imaging library."""
    ch = 1 if color_type == 0 else 4

    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    stride = w * ch
    rows = b"".join(b"\x00" + bytes(raw[y * stride:(y + 1) * stride]) for y in range(h))
    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, color_type, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(rows, 9))
        + chunk(b"IEND", b"")
    )


def card_masks(w, h, radius, stroke, rgb, edge_alpha):
    """Anti-aliased rounded-rectangle alpha mask and a thin inner edge stroke (4x4 supersampling)."""
    cx, cy, hx, hy = w / 2, h / 2, w / 2 - radius, h / 2 - radius

    def sdf(x, y):
        qx, qy = abs(x - cx) - hx, abs(y - cy) - hy
        return math.hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - radius

    ss = 4
    offsets = [(i + 0.5) / ss for i in range(ss)]
    mask = bytearray(b"\xff" * (w * h))
    edge = bytearray(w * h * 4)
    ring = radius + 2
    for y in range(h):
        near_y = y < ring or y >= h - ring
        for x in range(w):
            if not (near_y or x < ring or x >= w - ring):
                continue
            inside = band = 0
            for oy in offsets:
                for ox in offsets:
                    d = sdf(x + ox, y + oy)
                    if d <= 0:
                        inside += 1
                        if d >= -stroke:
                            band += 1
            mask[y * w + x] = round(255 * inside / (ss * ss))
            if band:
                i = (y * w + x) * 4
                edge[i:i + 3] = bytes(rgb)
                edge[i + 3] = round(255 * edge_alpha * band / (ss * ss))
    return mask, edge


def preview_windows(info):
    marks = {m["name"]: m["t"] for m in info["marks"]}
    outro = next(c["t"] for c in info["chapters"] if c["name"] == "Outro")
    return [
        (0.25, marks["title-held"] - 0.5),
        (marks["s4-intro"] + 0.1, marks["r1-counter"] + 0.9),
        (marks["s5-memory"] - 4.4, marks["s5-memory"] + 0.5),
        (outro + 0.1, info["d"]),
    ]


def encode_preview(ff, frames_dir, args, windows):
    """A ~24 s looping highlight reel with transparent rounded corners and a hairline cyan edge."""
    pw_, fps, fade, bg = args.preview_width, args.preview_fps, 0.2, "0x0A1019"
    ph_ = round(pw_ * VIEWPORT["height"] / VIEWPORT["width"] / 2) * 2
    radius = round(26 * pw_ / VIEWPORT["width"])
    mask, edge = card_masks(pw_, ph_, radius, 1.6, (0x22, 0xD3, 0xEE), 0.5)
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="tailgate-preview-"))
    try:
        write_png(tmp / "mask.png", pw_, ph_, 0, mask)
        write_png(tmp / "edge.png", pw_, ph_, 6, edge)
        total = sum(b - a for a, b in windows)
        cmd, chains = [ff, "-y", "-v", "error"], []
        for k, (a, b) in enumerate(windows):
            cmd += ["-framerate", str(args.fps), "-start_number", str(int(a * args.fps)), "-t", f"{b - a:.3f}", "-i", str(frames_dir / "f%05d.png")]
            chains.append(
                f"[{k}:v]fps={fps},scale={pw_}:{ph_}:flags=lanczos,format=yuv420p,"
                f"fade=t=in:st=0:d={fade}:color={bg},fade=t=out:st={b - a - fade:.3f}:d={fade}:color={bg},setpts=PTS-STARTPTS[v{k}]"
            )
        n = len(windows)
        cmd += ["-loop", "1", "-framerate", str(fps), "-i", str(tmp / "mask.png"), "-loop", "1", "-framerate", str(fps), "-i", str(tmp / "edge.png")]
        graph = (
            ";".join(chains) + ";" + "".join(f"[v{k}]" for k in range(n)) + f"concat=n={n}:v=1:a=0,format=rgb24[cat];"
            f"[cat][{n + 1}:v]overlay=format=rgb[edged];[{n}:v]format=gray[m];[edged]format=yuv420p[ey];[ey][m]alphamerge,format=yuva420p[out]"
        )
        cmd += ["-filter_complex", graph, "-map", "[out]", "-t", f"{total:.3f}", "-c:v", "libwebp_anim", "-lossless", "0",
                "-q:v", str(args.preview_quality), "-compression_level", "6", "-preset", "drawing", "-loop", "0", args.preview]
        subprocess.run(cmd, check=True)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


# ----------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--scale", type=float, default=1.5, help="device scale factor; 1.5 renders 1920x1080")
    ap.add_argument("--workers", type=int, default=min(4, os.cpu_count() or 1))
    ap.add_argument("--channel", default=None, help="installed browser to use, e.g. msedge or chrome")
    ap.add_argument("--crf", type=int, default=22, help="x264 quality, lower is better (22 + tune animation is ~half the size of 17)")
    ap.add_argument("--out", default=str(HERE / "tailgate-explainer.mp4"))
    ap.add_argument("--preview", default=str(HERE / "preview.webp"))
    ap.add_argument("--no-preview", action="store_true")
    ap.add_argument("--preview-width", type=int, default=896)
    ap.add_argument("--preview-fps", type=int, default=15)
    ap.add_argument("--preview-quality", type=int, default=70)
    ap.add_argument("--ffmpeg", default=None)
    ap.add_argument("--keep-frames", default=None, help="directory to keep the PNG frames in")
    ap.add_argument("--from-frames", default=None, help="encode from frames captured earlier instead of capturing again")
    ap.add_argument("--limit", type=int, default=0, help="render only the first N frames (testing)")
    ap.add_argument("--worker", type=int, default=-1, help=argparse.SUPPRESS)
    ap.add_argument("--of", type=int, default=1, help=argparse.SUPPRESS)
    ap.add_argument("--frames", type=int, default=0, help=argparse.SUPPRESS)
    ap.add_argument("--frames-dir", default=None, help=argparse.SUPPRESS)
    args = ap.parse_args()

    if args.worker >= 0:
        capture_worker(args)
        return

    ff = ffmpeg_exe(args.ffmpeg)
    info = probe(args)
    total = round(info["d"] * args.fps) + 1
    args.frames = min(total, args.limit) if args.limit else total
    print(f"duration {info['d']:.2f}s -> {args.frames} frames at {args.fps} fps")
    for c in info["chapters"]:
        print(f"  {int(c['t'] // 60)}:{int(c['t'] % 60):02d}  {c['name']}")

    reuse = bool(args.from_frames)
    if reuse:
        frames_dir = pathlib.Path(args.from_frames)
    else:
        frames_dir = pathlib.Path(args.keep_frames) if args.keep_frames else pathlib.Path(tempfile.mkdtemp(prefix="tailgate-frames-"))
        frames_dir.mkdir(parents=True, exist_ok=True)
    args.frames_dir = str(frames_dir)
    try:
        if not reuse:
            t0 = time.time()
            base = [sys.executable, str(pathlib.Path(__file__).resolve()), "--fps", str(args.fps), "--scale", str(args.scale),
                    "--frames", str(args.frames), "--frames-dir", str(frames_dir), "--of", str(args.workers)]
            if args.channel:
                base += ["--channel", args.channel]
            procs = [subprocess.Popen(base + ["--worker", str(w)]) for w in range(args.workers)]
            while any(p.poll() is None for p in procs):
                time.sleep(5)
                done = len(list(frames_dir.glob("f*.png")))
                print(f"\r  captured {done}/{args.frames} frames ({time.time() - t0:.0f}s)", end="", flush=True)
            print()
            if any(p.returncode for p in procs):
                sys.exit("a capture worker failed")
        missing = [i for i in range(args.frames) if not (frames_dir / f"f{i:05d}.png").exists()]
        if missing:
            sys.exit(f"missing frames, first: {missing[:5]}")
        encode_mp4(ff, frames_dir, args)
        print("wrote", args.out)
        if not args.no_preview:
            encode_preview(ff, frames_dir, args, preview_windows(info))
            print("wrote", args.preview)
    finally:
        if not reuse and not args.keep_frames:
            shutil.rmtree(frames_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
