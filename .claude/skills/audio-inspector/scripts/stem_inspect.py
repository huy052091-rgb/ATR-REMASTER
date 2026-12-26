#!/usr/bin/env python3
"""Compare stems with the original and the final render.

    python3 stem_inspect.py --original O.wav --vocals V.wav --no-vocals N.wav --final F.mp4

Any subset of two or more files works. Looks for instrumental lost under the voice
(Demucs ducking), gain that moves in the final render (pumping), dropouts, uneven
channels and format changes. Prints JSON and writes /tmp/stem_inspect.png.
"""
import argparse
import json
import sys

import audio_inspect as ai
from audio_inspect import np, rounded, signal

RATE = 22050  # enough for the voice range, and quick
VOICE = (200, 6000)
WINDOW = 0.25
SEGMENT = 5.0

# A healthy htdemucs split already loses 1.2 to 1.6 dB under the voice (three real tests,
# one of them with a known instrumental, where 1.2 was measured and 1.35 was true).
WATCH_DB = 2.0
LOSS_DB = 3.0
DIP_DB = 1.5
PUMP_DB = 3.0
SLIGHT_PUMP_DB = 1.5


def clock(seconds):
    return f"{int(seconds // 60)}:{int(seconds % 60):02d}"


def prepare(audio, rate):
    """Stereo at the working rate."""
    if len(audio) == 1:
        audio = np.repeat(audio, 2, axis=0)
    if rate == RATE:
        return audio.astype(np.float64)
    common = np.gcd(rate, RATE)
    return signal.resample_poly(audio.astype(np.float64), RATE // common, rate // common, axis=1)


def offset(reference, other):
    """Frames by which `other` is late, and how alike the two are at that offset (0 to 1)."""
    a, b = reference.sum(axis=0), other.sum(axis=0)
    cross = signal.correlate(b, a, method="fft")
    lags = signal.correlation_lags(len(b), len(a))
    near = np.abs(lags) <= 5 * RATE
    best = np.flatnonzero(near)[np.argmax(np.abs(cross[near]))]
    return int(lags[best]), float(abs(cross[best]) / np.sqrt(max((a @ a) * (b @ b), ai.EPS)))


def shifted(audio, late):
    return audio[:, late:] if late >= 0 else np.pad(audio, ((0, 0), (-late, 0)))


def window_power(audio, seconds):
    size = round(RATE * seconds)
    count = audio.shape[1] // size
    return (audio[:, :count * size] ** 2).mean(axis=0).reshape(count, size).mean(axis=1)


def in_voice_range(audio):
    return signal.sosfiltfilt(signal.butter(4, VOICE, "bandpass", fs=RATE, output="sos"), audio, axis=1)


# ---------- ducking ----------

def local_dip(voice, backing):
    """How far the instrumental drops while the voice sounds, against voice gaps within 3 s.

    Nearby gaps keep quiet verses and loud choruses out of the answer, but drum hits and fills
    do not, so the margin matters. Returns the drop and its margin, or None without enough gaps.
    """
    voice, level, reach = ai.db(voice), ai.db(backing), round(3 / WINDOW)
    loud = np.percentile(voice, 95)
    present = level > np.percentile(level, 95) - 40
    gap = (voice < loud - 20) & present
    drops = []
    for i in np.flatnonzero((voice > loud - 10) & present):
        around = slice(max(0, i - reach), i + reach + 1)
        nearby = level[around][gap[around]]
        if len(nearby) >= 2:
            drops.append(nearby.mean() - level[i])
    if len(drops) < 24:
        return None
    # Windows within the same 2 s share their gaps, so they count as one observation.
    return float(np.mean(drops)), float(2 * np.std(drops) / np.sqrt(len(drops) * WINDOW / 2))


def ducking(vocals, no_vocals, original=None):
    """Instrumental that went missing under the voice, in the 200 Hz-6 kHz range.

    Voice and instrumental are unrelated signals, so their powers add up:
    original = voice + instrumental. What the original has beyond the voice is what the
    instrumental stem should hold. The original's own level is no use for this: it rises
    with the voice, which looks like ducking when there is none.
    """
    length = min(x.shape[1] for x in (vocals, no_vocals, original) if x is not None)
    v, n = in_voice_range(vocals[:, :length]), in_voice_range(no_vocals[:, :length])
    voice, backing = window_power(v, WINDOW), window_power(n, WINDOW)
    singing = ai.db(voice) > np.percentile(ai.db(voice), 95) - 15
    if singing.sum() * WINDOW < 10:
        return {"verdict": "insufficient_data", "reason": "less than 10 s of singing"}
    dip = local_dip(voice, backing)
    drops = dip is not None and dip[0] - dip[1] >= DIP_DB
    report = {"local_dip_db": rounded(dip[0]) if dip else None, "local_dip_margin_db": rounded(dip[1]) if dip else None}

    if original is None:
        if drops:
            report["verdict"] = "possible_ducking"
            report["reason"] = "the instrumental drops under the voice, but without the original a damaged stem " \
                               "and a mix that makes room for the voice look the same"
        elif dip and dip[0] + dip[1] < DIP_DB:
            report["verdict"] = "no_ducking_evidence"
            report["reason"] = "the instrumental keeps its level next to the voice gaps"
        else:
            report["verdict"] = "insufficient_data"
            report["reason"] = "too few or too uneven voice gaps to judge without the original"
        return report

    o = in_voice_range(original[:, :length])
    # Demucs may save a stem at another gain. Original minus instrumental shows the voice's true level.
    gain = float(np.sum((o - n) * v) / max(np.sum(v * v), ai.EPS))
    expected = window_power(o, WINDOW) - gain ** 2 * voice

    per = round(SEGMENT / WINDOW)
    segments = [i for i in range(0, len(singing), per) if singing[i:i + per].sum() >= per // 4]
    want = np.array([expected[i:i + per][singing[i:i + per]].sum() for i in segments])
    have = np.array([backing[i:i + per][singing[i:i + per]].sum() for i in segments])
    picks = np.random.default_rng(0).integers(0, len(segments), (500, len(segments)))
    low, high = np.percentile(ai.db(want[picks].sum(axis=1)) - ai.db(have[picks].sum(axis=1)), [5, 95])
    loss = float(ai.db(want.sum()) - ai.db(have.sum()))
    each = ai.db(want) - ai.db(have)
    report.update({
        "lost_under_voice_db": rounded(loss),
        "lost_range_db": [rounded(low), rounded(high)],
        "vocal_gain_correction_db": rounded(20 * np.log10(max(abs(gain), 1e-6))),
        "worst_segments": [{"time": clock(segments[i] * WINDOW), "seconds": segments[i] * WINDOW, "lost_db": rounded(each[i])}
                           for i in sorted(np.argsort(each)[::-1][:5]) if each[i] > WATCH_DB],
        "segments": [(segments[i] * WINDOW, float(each[i])) for i in range(len(segments))],
    })
    if loss >= LOSS_DB and low >= WATCH_DB:
        report["verdict"] = "likely_ducking"
        report["reason"] = "clearly more instrumental is missing under the voice than a healthy split loses"
    elif loss >= WATCH_DB:
        report["verdict"] = "possible_ducking"
        report["reason"] = "a little more instrumental is missing under the voice than a healthy split loses"
    else:
        report["verdict"] = "no_ducking_evidence"
        report["reason"] = "the instrumental drops with the voice in the original mix too" if drops \
            else "no more is missing under the voice than a healthy split loses"
    return report


# ---------- pumping ----------

def loudness_curve(audio, seconds=1.0):
    return ai.db(window_power(signal.sosfilt(ai.k_weighting(RATE), audio, axis=1), seconds))


def pumping(source, final):
    """Gain between source and final, second by second. Plain gain and EQ keep it nearly constant."""
    a, b = loudness_curve(source), loudness_curve(final)
    count = min(len(a), len(b))
    a, b = a[:count], b[:count]
    used = a > np.percentile(a, 95) - 25
    if used.sum() < 10:
        return {"verdict": "insufficient_data", "reason": "less than 10 s to compare"}
    gain = np.where(used, b - a, np.nan)
    low, high = np.nanpercentile(gain, [5, 95])
    spread = high - low
    follows = np.corrcoef(a[used], gain[used])[0, 1] if spread > 0.2 else 0.0
    middle = np.nanmedian(gain)
    away = np.nan_to_num(np.abs(gain - middle))
    # A jump held for 3 s is plainly heard, even when the rest of the song is steady.
    held = max(np.lib.stride_tricks.sliding_window_view(side, 3).min(axis=1).max()
               for side in np.nan_to_num([gain - middle, middle - gain]))
    worst = []
    for i in np.argsort(away)[::-1]:
        if len(worst) == 5 or away[i] < SLIGHT_PUMP_DB / 2:
            break
        if all(abs(i - w) >= 5 for w in worst):
            worst.append(int(i))
    return {
        "verdict": "likely_pumping" if spread > PUMP_DB or held > PUMP_DB else "slight_gain_movement" if spread > SLIGHT_PUMP_DB else "steady_gain",
        "gain_spread_db": rounded(spread),
        "largest_3s_jump_db": rounded(held),
        "quiet_parts_raised": bool(follows < -0.5),
        "worst_moments": [{"time": clock(i), "seconds": i, "gain_vs_typical_db": rounded(gain[i] - middle)} for i in sorted(worst)],
        "curve": gain,
    }


# ---------- image ----------

COLORS = {"original": "#d28e05", "vocals": "#9887ef", "no_vocals": "#e24d8b", "final": "#00a3b8"}
LABELS = {"original": "Gốc", "vocals": "Giọng", "no_vocals": "Nhạc nền", "final": "Bản final"}


def draw(tracks, duck, pump, out):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.ticker import MaxNLocator

    ai.chart_style(plt)
    segments = duck.get("segments") if duck else None
    curve = pump.get("curve") if pump else None
    rows = 1 + bool(segments) + (curve is not None)
    figure, axes = plt.subplots(rows, 1, figsize=(13, 5 + 2.6 * (rows - 1)), layout="constrained", sharex=True,
                                squeeze=False, height_ratios=[2] + [1] * (rows - 1))
    axes = list(axes[:, 0])
    rest = axes[1:]
    top = -120
    for name, audio in tracks.items():
        level = ai.db(window_power(audio, 1.0))
        top = max(top, level.max())
        axes[0].plot(np.arange(len(level)) + 0.5, np.maximum(level, -80), color=COLORS[name], lw=2, label=LABELS[name],
                     ls=(0, (2, 1)) if name == "vocals" else "-")
    axes[0].set_ylim(top - 45, top + 3)
    axes[0].set_title("Mức RMS từng giây: xem Nhạc nền có tụt đúng lúc Giọng lên không", color=ai.INK)
    axes[0].legend(frameon=False, ncols=4, loc="lower left", labelcolor=ai.INK)
    if segments:
        axis = rest.pop(0)
        starts, lost = np.array(segments).T
        lost = np.clip(np.nan_to_num(lost), -6, 12)
        axis.bar(starts + SEGMENT / 2, lost, width=SEGMENT * 0.85, color=COLORS["no_vocals"])
        axis.axhline(WATCH_DB, color=ai.MUTED, lw=1, ls=(0, (4, 4)))
        axis.set_ylim(min(-1, lost.min() - 0.5), max(4, lost.max() + 0.5))
        axis.set_title(f"Nhạc nền bị hụt dưới giọng, 200 Hz–6 kHz (nét đứt: mốc {WATCH_DB:g} dB)", color=ai.INK)
    if curve is not None:
        axis = rest.pop(0)
        change = curve - np.nanmedian(curve)
        axis.plot(np.arange(len(change)) + 0.5, change, color=COLORS["final"], lw=2)
        axis.axhline(0, color=ai.MUTED, lw=1)
        limit = max(3, np.nanmax(np.abs(change)) + 0.5)
        axis.set_ylim(-limit, limit)
        axis.set_title(f"Gain của bản final so với {LABELS[pump['source']]} (phẳng là ổn, nhấp nhô là pumping)", color=ai.INK)
    for axis in axes:
        axis.set_ylabel("dB")
        axis.grid(color=ai.GRID, lw=0.6)
        axis.set_axisbelow(True)
        axis.spines[["top", "right"]].set_visible(False)
    axes[-1].xaxis.set_major_locator(MaxNLocator(12, steps=[1, 1.5, 3, 6, 10]))
    axes[-1].xaxis.set_major_formatter(lambda s, _: clock(max(s, 0)))
    axes[-1].set_xlim(0, max(x.shape[1] for x in tracks.values()) / RATE)
    figure.savefig(out, dpi=110)


# ---------- report ----------

def inspect(files):
    """`files` maps original, vocals, no_vocals, final to (channels, frames) audio and its rate."""
    facts, tracks, flags = {}, {}, []
    for name, (audio, rate) in files.items():
        stereo = ai.stereo_report(audio, rate)
        facts[name] = {
            "duration_s": rounded(audio.shape[1] / rate), "sample_rate": rate, "channels": len(audio),
            "integrated_lufs": rounded(ai.integrated_lufs(audio, rate)),
            "true_peak_dbtp": rounded(ai.true_peak_db(audio), 2),
            "left_minus_right_db": stereo.get("left_minus_right_db"),
            "silences": ai.silences(audio, rate),
        }
        tracks[name] = prepare(audio, rate)

    reference = next(name for name in ("original", "no_vocals", "final", "vocals") if name in files)
    unrelated = set()
    for name in tracks:
        if name == reference or {name, reference} == {"vocals", "no_vocals"}:
            continue
        late, alike = offset(tracks[reference], tracks[name])
        if alike < 0.1:
            unrelated.add(name)
            flags.append(f"{name}: does not match {reference}, probably another song or version")
            continue
        facts[name][f"late_vs_{reference}_ms"] = rounded(late / RATE * 1000)
        tracks[name] = shifted(tracks[name], late)

    duck = pump = None
    if {"vocals", "no_vocals"} <= set(tracks) - unrelated:
        usable = tracks.get("original")
        duck = ducking(tracks["vocals"], tracks["no_vocals"], usable)
    if "final" in tracks and "final" not in unrelated:
        sources = [name for name in ("original", "no_vocals") if name in tracks and name not in unrelated]
        if sources:
            # A karaoke render follows the instrumental, a remaster follows the original.
            source = max(sources, key=lambda name: offset(tracks[name], tracks["final"])[1])
            pump = {"source": source, **pumping(tracks[source], tracks["final"])}

    for name, fact in facts.items():
        if name in ("original", "final") and fact["true_peak_dbtp"] > -1:
            flags.append(f"{name}: true peak {fact['true_peak_dbtp']} dBTP is over -1")
        if abs(fact["left_minus_right_db"] or 0) > 1.5:
            side = "left" if fact["left_minus_right_db"] > 0 else "right"
            flags.append(f"{name}: {side} channel is {abs(fact['left_minus_right_db'])} dB louder")
        if name != "vocals":
            flags += [f"{name}: silent from {clock(s['start_s'])} to {clock(s['end_s'])}"
                      for s in fact["silences"] if s["where"] == "inside"]
        for key in ("sample_rate", "channels"):
            if fact[key] != facts[reference][key]:
                flags.append(f"{name}: {key} {fact[key]}, {reference} has {facts[reference][key]}")
    return facts, duck, pump, flags, tracks


def main():
    parser = argparse.ArgumentParser(description="Compare stems, original and final render.")
    for name in ("original", "vocals", "no-vocals", "final"):
        parser.add_argument(f"--{name}")
    parser.add_argument("--out", default="/tmp/stem_inspect.png", help="image path")
    args = parser.parse_args()
    names = {name: getattr(args, name) for name in ("original", "vocals", "no_vocals", "final") if getattr(args, name)}
    if len(names) < 2:
        sys.exit("Give at least two files. For one file, or an original/mastered pair, use audio_inspect.py.")
    facts, duck, pump, flags, tracks = inspect({name: ai.load(ai.find_file(path)) for name, path in names.items()})
    draw(tracks, duck, pump, args.out)
    for part, extra in ((duck, "segments"), (pump, "curve")):
        if part:
            part.pop(extra, None)
    print(json.dumps({"files": facts, "ducking": duck, "pumping": pump, "flags": flags, "image": args.out},
                     ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
