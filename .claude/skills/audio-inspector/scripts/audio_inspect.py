#!/usr/bin/env python3
"""Measure one song, or an original/mastered pair, and draw the comparison image.

    python3 audio_inspect.py SONG
    python3 audio_inspect.py ORIGINAL MASTERED

Prints a JSON report and writes the image to /tmp/audio_inspect.png.
Missing libraries are installed once into ~/.cache/audio-inspector/venv, so the
system Python is never changed.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from pathlib import Path

VENV = Path(os.environ.get("AUDIO_INSPECTOR_VENV", Path.home() / ".cache/audio-inspector/venv"))
PACKAGES = ["librosa", "soundfile", "matplotlib"]


def ensure_libraries():
    """Continue in the private venv when this Python lacks a library."""
    try:
        import librosa, matplotlib, soundfile  # noqa: F401, E401
        return
    except ImportError:
        pass
    python = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if os.environ.get("AUDIO_INSPECTOR_BOOTSTRAPPED"):
        sys.exit(f"Libraries still missing after install. Delete {VENV} and run again.")
    ready = python.exists() and subprocess.run(
        [python, "-c", "import librosa, matplotlib, soundfile"], capture_output=True).returncode == 0
    if not ready:
        print(f"Installing {', '.join(PACKAGES)} into {VENV} ...", file=sys.stderr)
        subprocess.run([sys.executable, "-m", "venv", "--clear", VENV], check=True)
        subprocess.run([python, "-m", "pip", "install", "-q", "--disable-pip-version-check", *PACKAGES],
                       check=True, stdout=sys.stderr)
    env = {**os.environ, "AUDIO_INSPECTOR_BOOTSTRAPPED": "1"}
    sys.exit(subprocess.run([python, *sys.argv], env=env).returncode)


ensure_libraries()

import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402
from scipy import signal  # noqa: E402

BANDS = {
    "sub_bass": (20, 80),
    "low_mid_mud": (250, 350),
    "vocal_presence": (2000, 4000),
    "ai_harshness": (6500, 10000),
}
FFT = 8192
EPS = 1e-20


def db(power):
    return 10 * np.log10(np.maximum(power, EPS))


def rounded(value, digits=1):
    return round(float(value), digits) if np.isfinite(value) else None


# ---------- loading ----------

def find_file(name):
    """macOS stores accents decomposed, so a typed Vietnamese name may not match byte for byte."""
    path = Path(name).expanduser()
    if path.exists():
        return path
    wanted = unicodedata.normalize("NFC", path.name)
    if path.parent.is_dir():
        for other in path.parent.iterdir():
            if unicodedata.normalize("NFC", other.name) == wanted:
                return other
    sys.exit(f"File not found: {name}")


def load(path):
    """Samples as (channels, frames) at the file's own rate. ffmpeg covers M4A/AAC and video."""
    try:
        audio, rate = sf.read(path, dtype="float32", always_2d=True)
    except sf.LibsndfileError:
        if not shutil.which("ffmpeg"):
            sys.exit(f"Cannot read {path.name}: this format needs ffmpeg (macOS: brew install ffmpeg).")
        with tempfile.TemporaryDirectory() as folder:
            wav = Path(folder) / "decoded.wav"
            subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vn", "-c:a", "pcm_f32le", wav], check=True)
            audio, rate = sf.read(wav, dtype="float32", always_2d=True)
    if len(audio) < rate:
        sys.exit(f"{path.name} is shorter than one second.")
    if not np.any(np.abs(audio) > 1e-5):
        sys.exit(f"{path.name} is silent.")
    if audio.shape[1] > 2:
        sys.exit(f"{path.name} has {audio.shape[1]} channels. Only mono and stereo are supported.")
    return audio.T, rate


# ---------- loudness and peaks ----------

def k_weighting(rate):
    """ITU-R BS.1770 pre-filter, derived for any sample rate."""
    f0, gain, q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    k = np.tan(np.pi * f0 / rate)
    vh = 10 ** (gain / 20)
    vb = vh ** 0.4996667741545416
    a0 = 1 + k / q + k * k
    shelf = [(vh + vb * k / q + k * k) / a0, 2 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0,
             1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0]
    f0, q = 38.13547087602444, 0.5003270373238773
    k = np.tan(np.pi * f0 / rate)
    a0 = 1 + k / q + k * k
    highpass = [1, -2, 1, 1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0]
    return np.array([shelf, highpass])


def integrated_lufs(audio, rate):
    """Gated loudness: 400 ms blocks every 100 ms, gates at -70 LUFS and 10 LU below the mean."""
    weighted = signal.sosfilt(k_weighting(rate), audio.astype(np.float64), axis=1)
    hop = round(rate * 0.1)
    count = weighted.shape[1] // hop
    tenths = (weighted[:, :count * hop] ** 2).reshape(len(audio), count, hop).mean(axis=2).sum(axis=0)
    blocks = np.convolve(tenths, np.ones(4) / 4, mode="valid")
    if len(audio) == 1:
        blocks = blocks * 2  # a mono file plays from both speakers
    loudness = -0.691 + db(blocks)
    kept = blocks[loudness > -70]
    if not len(kept):
        return -np.inf
    gate = -0.691 + db(kept.mean()) - 10
    return -0.691 + db(blocks[(loudness > -70) & (loudness > gate)].mean())


def true_peak_db(audio):
    """Peak of the 4x oversampled signal, in dBTP."""
    peak = 0.0
    block, edge = 1 << 20, 64
    for channel in audio:
        for start in range(0, len(channel), block):
            piece = channel[max(0, start - edge):start + block + edge]
            peak = max(peak, np.abs(signal.resample_poly(piece, 4, 1)).max())
    return 20 * np.log10(max(peak, EPS))


def flat_tops(audio):
    """Runs of 3+ equal samples at the very top of the file: the mark of hard clipping."""
    runs = 0
    for channel in audio:
        top = np.abs(channel) >= 0.999 * np.abs(channel).max()
        held = top[1:] & (channel[1:] == channel[:-1])
        pairs = held[1:] & held[:-1]
        runs += int(np.sum(pairs[1:] & ~pairs[:-1]) + pairs[0])
    return runs


# ---------- spectrum ----------

def frame_powers(audio, rate):
    """STFT power, averaged over the channels: (bins, frames)."""
    power = 0
    for channel in audio:
        freqs, times, spectrum = signal.stft(channel, rate, nperseg=FFT, noverlap=FFT // 2, padded=False)
        power = power + np.abs(spectrum) ** 2
    return freqs, times, power / len(audio)


def per_octave(freqs, power, low, high):
    """Band level per octave, in dB, so that wide and narrow bands compare fairly."""
    inside = (freqs >= low) & (freqs < high)
    return db(power[inside].sum(axis=0) / np.log2(high / low))


def harsh_moments(freqs, times, power, count=5):
    """Loud moments where 6.5-10 kHz stands out most against 250 Hz-4 kHz. At least 5 s apart."""
    step = max(1, round(0.5 / (times[1] - times[0])))
    usable = power.shape[1] // step * step
    slow = power[:, :usable].reshape(len(freqs), -1, step).mean(axis=2)
    level = db(slow.sum(axis=0))
    excess = per_octave(freqs, slow, *BANDS["ai_harshness"]) - per_octave(freqs, slow, 250, 4000)
    excess[level < level.max() - 12] = -np.inf
    found = []
    for i in np.argsort(excess)[::-1]:
        at = times[i * step]
        if not np.isfinite(excess[i]) or len(found) == count:
            break
        if all(abs(at - other["seconds"]) >= 5 for other in found):
            found.append({"time": f"{int(at // 60)}:{int(at % 60):02d}", "seconds": rounded(at),
                          "harsh_db": rounded(excess[i])})
    return found


# ---------- stereo ----------

def correlation(left, right):
    return float(np.sum(left * right) / np.sqrt(max(np.sum(left ** 2) * np.sum(right ** 2), EPS)))


def mono_loss_db(left, right):
    """Level change when a phone sums to mono. 0 = nothing lost, -3 = unrelated sides."""
    return db(np.mean(((left + right) / 2) ** 2)) - db((np.mean(left ** 2) + np.mean(right ** 2)) / 2)


def stereo_report(audio, rate):
    if len(audio) == 1:
        return {"mono_file": True, "correlation": 1.0}
    left, right = audio.astype(np.float64)
    second = left[:len(left) // rate * rate].reshape(-1, rate), right[:len(right) // rate * rate].reshape(-1, rate)
    energy = (second[0] ** 2 + second[1] ** 2).sum(axis=1)
    loud = np.flatnonzero(energy > energy.max() * 10 ** -2.5)
    each = np.array([correlation(second[0][i], second[1][i]) for i in loud])
    worst = int(loud[np.argmin(each)])
    vocal = signal.sosfiltfilt(signal.butter(4, [200, 4000], "bandpass", fs=rate, output="sos"), audio, axis=1)
    return {
        "correlation": rounded(correlation(left, right), 2),
        "lowest_1s": rounded(each.min(), 2),
        "lowest_1s_time": f"{worst // 60}:{worst % 60:02d}",
        "negative_time_pct": rounded(100 * np.mean(each < 0)),
        "vocal_band_correlation": rounded(correlation(*vocal), 2),
        "vocal_band_mono_loss_db": rounded(mono_loss_db(*vocal)),
        "mono_loss_db": rounded(mono_loss_db(left, right)),
        "left_minus_right_db": rounded(db(np.mean(left ** 2)) - db(np.mean(right ** 2))),
    }


def silences(audio, rate, below_db=-45, at_least=0.8):
    """Stretches where every channel stays under the limit, with their place in the song."""
    hop = round(rate / 100)
    count = audio.shape[1] // hop
    peaks = np.abs(audio[:, :count * hop]).max(axis=0).reshape(count, hop).max(axis=1)
    quiet = np.concatenate([[False], peaks < 10 ** (below_db / 20), [False]])
    edges = np.flatnonzero(quiet[1:] != quiet[:-1])
    return [{"start_s": rounded(start / 100), "end_s": rounded(end / 100),
             "where": "start" if start == 0 else "end" if end == count else "inside"}
            for start, end in zip(edges[::2], edges[1::2]) if end - start >= at_least * 100]


# ---------- the app's own diagnosis ----------
# Same measures, limits and rules as src/audio/audioAnalyzer.ts, so this report and
# the Auto-Fix button agree. When that file changes, change this section too.

def app_tone(audio, rate):
    left, right = audio[0], audio[-1]
    size = 8192 if rate > 64000 else 4096
    count = min(300, max(1, len(left) // size))
    starts = [0] if count == 1 else [f * (len(left) - size) // (count - 1) for f in range(count)]
    window = signal.get_window("hann", size)
    frames = np.stack([left[s:s + size] for s in starts]), np.stack([right[s:s + size] for s in starts])
    mid = np.abs(np.fft.rfft((frames[0] + frames[1]) / 2 * window))[:, :size // 2] ** 2
    side = np.abs(np.fft.rfft((frames[0] - frames[1]) / 2 * window))[:, :size // 2] ** 2
    mid[:, 0] = side[:, 0] = 0
    power = (mid + side).sum(axis=1)
    kept = power >= 0.05 * power.mean()
    mid, side = mid[kept].sum(axis=0), side[kept].sum(axis=0)
    freqs = np.arange(size // 2) * rate / size

    def total(spectrum, low, high):
        return spectrum[(freqs >= low) & (freqs < high)].sum()

    def ratio_db(a, b):
        return max(-60.0, float(db(a / max(b, EPS))))

    whole = total(mid + side, 20, 20000)

    def level(low, high):
        return ratio_db(total(mid + side, low, high) / np.log2(high / low), whole)

    return {
        "mud_db": level(250, 350) - (level(120, 200) + level(500, 1000)) / 2,
        "harsh_db": level(6500, 10000) - level(250, 4000),
        "side_db": ratio_db(total(side, 200, 16000), total(mid, 200, 16000)),
    }


def app_diagnosis(tone, lufs, true_peak):
    mud, harsh, side = tone["mud_db"], tone["harsh_db"], tone["side_db"]
    gap = lufs + 14
    de_ess = float(np.interp(harsh, [-9, 0], [0, 0.75]))
    return {
        "mud_db": rounded(mud), "mud": "heavy" if mud > 5 else "slight" if mud > 2 else "clean",
        "harsh_db": rounded(harsh), "harsh": "harsh" if harsh > -6 else "smooth",
        "side_db": rounded(side), "width": "mono" if side < -40 else "narrow" if side < -18 else "good",
        "loudness": "quiet" if gap < -1 else "loud" if gap > 1 else "peaks" if true_peak > -1 else "good",
        "auto_fix_settings": {
            "targetLufs": -14,
            "mudDb": rounded(np.interp(mud, [1, 6], [0, -5])) + 0.0,
            "lowDb": 0, "presenceDb": 0, "airDb": 0,
            "deEss": rounded(de_ess, 2),
            "widthDb": 0 if side < -40 else rounded(np.interp(side, [-26, -15], [4, 0])),
            "warmth": rounded(de_ess * 0.4, 2),
            "humanizeVocal": 0,
        },
    }


# ---------- report ----------

def measure(path):
    audio, rate = load(path)
    lufs = integrated_lufs(audio, rate)
    peak = 20 * np.log10(np.abs(audio).max())
    true_peak = true_peak_db(audio)
    freqs, times, power = frame_powers(audio, rate)
    mean = power.mean(axis=1)
    audible = mean[(freqs >= 20) & (freqs < 20000)].sum()
    bands = {}
    for name, (low, high) in BANDS.items():
        inside = (freqs >= low) & (freqs < high)
        bands[name] = {"range_hz": f"{low}-{high}", "share_of_total_db": rounded(db(mean[inside].sum() / audible))}
    report = {
        "file": path.name,
        "duration_s": rounded(audio.shape[1] / rate),
        "sample_rate": rate,
        "channels": len(audio),
        "integrated_lufs": rounded(lufs),
        "true_peak_dbtp": rounded(true_peak, 2),
        "crest_factor_db": rounded(peak - db(np.mean(audio.astype(np.float64) ** 2))),
        "peak_to_loudness_db": rounded(true_peak - lufs),
        "clipped_runs": flat_tops(audio),
        "silences": silences(audio, rate),
        "bands": bands,
        "stereo": stereo_report(audio, rate),
        "app_diagnosis": app_diagnosis(app_tone(audio, rate), lufs, true_peak),
        "harshest_moments": harsh_moments(freqs, times, power),
    }
    return {"report": report, "audio": audio, "rate": rate, "lufs": lufs, "freqs": freqs, "mean": mean}


def compare(before, after):
    """What mastering changed. Bands are compared at equal loudness, so louder is not mistaken for brighter."""
    b, a = before["report"], after["report"]
    level = after["lufs"] - before["lufs"]
    bands = {}
    for name, (low, high) in BANDS.items():
        change = per_octave(after["freqs"], after["mean"], low, high) - per_octave(before["freqs"], before["mean"], low, high)
        bands[name] = rounded(change - level)
    result = {
        "loudness_change_lu": rounded(level),
        "crest_factor_change_db": rounded(a["crest_factor_db"] - b["crest_factor_db"]),
        "band_change_db_at_equal_loudness": bands,
    }
    if b["channels"] == a["channels"] == 2:
        for key in ("correlation", "vocal_band_correlation", "vocal_band_mono_loss_db"):
            result[f"{key}_change"] = rounded(a["stereo"][key] - b["stereo"][key], 2)
    if abs(a["duration_s"] - b["duration_s"]) > 1:
        result["warning"] = "Durations differ by more than 1 s: these may not be the same version of the song."
    return result


# ---------- image ----------

SURFACE, INK, MUTED, GRID = "#191919", "#efefef", "#9c9c9c", "#383838"
COLORS = ["#d28e05", "#00a3b8"]  # amber = original, cyan = master, as in the app
BLUES = ["#191919", "#0e3d7e", "#1b64be", "#338ced", "#84b9f3", "#cce3fd"]
BAND_LABELS = {"sub_bass": "Sub 20–80", "low_mid_mud": "Đục 250–350",
               "vocal_presence": "Giọng 2–4k", "ai_harshness": "Chói AI 6.5–10k"}


def smooth_curve(item):
    """1/6-octave spectrum in dB per octave, shifted to the loudness of a -14 LUFS song."""
    centers = 20 * 2 ** (np.arange(0, 60) / 6)
    centers = centers[centers < min(18000, item["rate"] / 2.3)]
    grid = np.geomspace(20 * 2 ** (-1 / 12), centers[-1] * 2 ** (1 / 12), 6000)
    density = np.interp(grid, item["freqs"], item["mean"])
    curve = [db(np.mean((density * grid)[(grid >= c * 2 ** (-1 / 12)) & (grid < c * 2 ** (1 / 12))])) for c in centers]
    return centers, np.array(curve) - item["lufs"] - 14


def chart_style(plt):
    plt.rcParams.update({"font.size": 10, "text.color": INK, "axes.labelcolor": MUTED, "axes.edgecolor": GRID,
                         "xtick.color": MUTED, "ytick.color": MUTED, "figure.facecolor": SURFACE,
                         "axes.facecolor": SURFACE, "axes.titlelocation": "left", "axes.titlesize": 11})


def draw(items, out):
    import librosa
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.colors import LinearSegmentedColormap
    from matplotlib.ticker import MultipleLocator

    chart_style(plt)
    blues = LinearSegmentedColormap.from_list("blues", BLUES)
    names = ["Before (gốc)", "After (master)"] if len(items) == 2 else [""]
    pair = len(items) == 2
    figure, axes = plt.subplots(2 + 2 * pair, 1, figsize=(13, 14 if pair else 8.5), layout="constrained",
                                height_ratios=[1, 1, 1.25, 0.7] if pair else [1, 1.1])
    for axis, item, name in zip(axes, items, names):
        rate = 32000
        mono = librosa.resample(item["audio"].mean(axis=0), orig_sr=item["rate"], target_sr=rate, res_type="polyphase")
        hop = max(512, len(mono) // 2600)
        mel = librosa.feature.melspectrogram(y=mono, sr=rate, n_fft=4096, hop_length=hop, n_mels=160, fmin=20, fmax=16000)
        level = db(mel) - item["lufs"] - 14
        item["mel"] = level
        centers = librosa.mel_frequencies(160, fmin=20, fmax=16000)
        axis.meshed = axis.pcolormesh(np.arange(mel.shape[1]) * hop / rate, np.arange(160), level, cmap=blues,
                                      shading="nearest", rasterized=True)
        ticks = [100, 300, 1000, 2000, 4000, 6500, 10000, 16000]
        axis.set_yticks(np.interp(ticks, centers, np.arange(160)), [f"{t / 1000:g}k" if t >= 1000 else t for t in ticks])
        for edge in BANDS["ai_harshness"]:
            axis.axhline(np.interp(edge, centers, np.arange(160)), color=INK, lw=0.7, ls=(0, (4, 4)), alpha=0.6)
        minutes = mel.shape[1] * hop / rate / 60
        axis.xaxis.set_major_locator(MultipleLocator(30 if minutes > 2 else 10 if minutes > 0.5 else 2))
        axis.xaxis.set_major_formatter(lambda s, _: f"{int(s // 60)}:{int(s % 60):02d}")
        axis.set_ylabel("Hz")
        axis.set_title(f"Mel Spectrogram  {name}   (giữa hai nét đứt: 6.5–10 kHz)", color=INK)
    top = max(np.percentile(item["mel"], 99.7) for item in items)
    for axis in axes[:len(items)]:
        axis.meshed.set_clim(top - 65, top)
    figure.colorbar(axes[0].meshed, ax=list(axes[:len(items)]), pad=0.01, label="dB (đã cân cùng độ lớn)").outline.set_visible(False)

    curves = [smooth_curve(item) for item in items]
    axis = axes[len(items)]
    for (centers, curve), color, name in zip(curves, COLORS, names):
        axis.plot(centers, curve, color=color, lw=2, label=name)
    if pair:
        axis.legend(frameon=False, loc="lower left", labelcolor=INK)
    axis.set_title("Frequency Response, làm mượt 1/6 quãng tám" + (", đã cân cùng độ lớn" if pair else ""), color=INK)
    axis.set_ylabel("dB")
    lows = np.concatenate([curve for _, curve in curves])
    axis.set_ylim(max(lows.min(), lows.max() - 50) - 2, lows.max() + 6)
    response = [axis]
    if pair:
        size = min(len(curve) for _, curve in curves)
        change = curves[1][1][:size] - curves[0][1][:size]
        axis = axes[-1]
        axis.axhline(0, color=MUTED, lw=1)
        axis.plot(curves[0][0][:size], change, color=INK, lw=2)
        limit = max(3, np.abs(change[curves[0][0][:size] > 30]).max() + 0.5)
        axis.set_ylim(-limit, limit)
        axis.set_title("Chênh lệch After − Before (trên 0: master nhiều hơn)", color=INK)
        axis.set_ylabel("dB")
        response.append(axis)
    for axis in response:
        axis.set_xscale("log")
        axis.set_xlim(20, 18000)
        ticks = [20, 50, 100, 300, 1000, 3000, 6500, 10000, 16000]
        axis.set_xticks(ticks, [f"{t / 1000:g}k" if t >= 1000 else t for t in ticks])
        axis.minorticks_off()
        axis.grid(color=GRID, lw=0.6)
        axis.set_axisbelow(True)
        for spine in ("top", "right"):
            axis.spines[spine].set_visible(False)
        for name, (low, high) in BANDS.items():
            axis.axvspan(low, high, color=INK, alpha=0.07, lw=0)
            if axis is response[0]:
                axis.text((low * high) ** 0.5, 0.97, BAND_LABELS[name], transform=axis.get_xaxis_transform(),
                          ha="center", va="top", color=MUTED, fontsize=9)
    axes[-1].set_xlabel("Hz")
    figure.savefig(out, dpi=110)


def main():
    parser = argparse.ArgumentParser(description="Measure a song or an original/mastered pair.")
    parser.add_argument("original")
    parser.add_argument("mastered", nargs="?")
    parser.add_argument("--out", default="/tmp/audio_inspect.png", help="image path")
    args = parser.parse_args()
    items = [measure(find_file(name)) for name in (args.original, args.mastered) if name]
    result = {"original" if len(items) == 2 else "song": items[0]["report"]}
    if len(items) == 2:
        result["mastered"] = items[1]["report"]
        result["comparison"] = compare(*items)
    draw(items, args.out)
    result["image"] = args.out
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
