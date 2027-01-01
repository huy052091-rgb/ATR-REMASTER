#!/usr/bin/env python3
"""Check how well Whisper can make out the lyrics, before and after mastering.

    python3 vocal_check.py ORIGINAL [MASTERED] [--lyrics lyrics.txt] [--language vi]

Uses only a Whisper that is already on this machine with a downloaded model:
openai-whisper or faster-whisper. It never installs or downloads anything.
"""
import argparse
import difflib
import json
import os
import re
import shutil
import subprocess
import sys
import unicodedata
from pathlib import Path

ORDER = ["large-v3-turbo", "turbo", "large-v3", "large-v2", "large", "medium", "small", "base", "tiny"]


def python_of(command):
    """The interpreter behind an installed `whisper` command, for pipx and other venvs."""
    path = shutil.which(command)
    if not path:
        return None
    first = Path(path).read_bytes().split(b"\n", 1)[0].decode(errors="ignore")
    return first[2:].strip() if first.startswith("#!") and "python" in first and " " not in first[2:].strip() else None


def has(python, module):
    code = f"import importlib.util, sys; sys.exit(importlib.util.find_spec('{module}') is None)"
    return subprocess.run([python, "-c", code], capture_output=True).returncode == 0


def downloaded_models(engine):
    if engine == "whisper":
        cache = Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache")) / "whisper"
        found = {f.stem: f.stem for f in cache.glob("*.pt")}
    else:
        hub = Path(os.environ.get("HF_HUB_CACHE", Path(os.environ.get("HF_HOME", Path.home() / ".cache/huggingface")) / "hub"))
        found = {f.parents[2].name.split("faster-whisper-")[-1]: str(f.parent)
                 for f in hub.glob("models--*faster-whisper-*/snapshots/*/model.bin")}
    return {name: found[name] for name in ORDER if name in found}


def find_engine(wanted):
    pythons = [sys.executable, python_of("whisper"), shutil.which("python3")]
    missing_model = False
    for engine in ("faster_whisper", "whisper"):
        for python in dict.fromkeys(p for p in pythons if p):
            if not has(python, engine):
                continue
            models = downloaded_models(engine)
            if wanted and wanted in models:
                return python, engine, wanted, models[wanted]
            if models and not wanted:
                name = next(iter(models))
                return python, engine, name, models[name]
            missing_model = True
    if missing_model:
        return "Whisper is installed, but " + (f"model '{wanted}'" if wanted else "no model") + " has been downloaded."
    return "Whisper is not installed on this machine."


def samples(file):
    """16 kHz mono through ffmpeg when there is one, so both engines hear the same thing."""
    if not shutil.which("ffmpeg"):
        return file
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", file, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
                         check=True, stdout=subprocess.PIPE).stdout
    return np.frombuffer(raw, np.float32).copy()


def transcribe(engine, model_path, language, files):
    """Runs inside the interpreter that has Whisper. Prints one JSON list."""
    results = []
    if engine == "whisper":
        import whisper
        model = whisper.load_model(model_path)
    else:
        from faster_whisper import WhisperModel
        model = WhisperModel(model_path, device="cpu", compute_type="int8", local_files_only=True)
    for file in files:
        # Each window stands alone, so one misheard line cannot spread to the rest of the song.
        options = dict(language=language, word_timestamps=True, condition_on_previous_text=False, temperature=0.0)
        if engine == "whisper":
            segments = model.transcribe(samples(file), fp16=False, **options)["segments"]
            words = [(w["word"], w["start"], w["probability"]) for s in segments for w in s["words"]]
        else:
            segments, _ = model.transcribe(samples(file), **options)
            words = [(w.word, w.start, w.probability) for s in segments for w in (s.words or [])]
        results.append(words)
    print("\n@@RESULT@@" + json.dumps(results, default=float))


def plain_words(text):
    text = re.sub(r"\[[^\]]*\]", " ", unicodedata.normalize("NFC", text).lower())  # drops [Verse], [Chorus]
    return re.findall(r"[^\W_]+", text)


def found_pct(lyrics, heard):
    """Share of the lyric words that were heard, in order."""
    blocks = difflib.SequenceMatcher(None, lyrics, heard, autojunk=False).get_matching_blocks()
    return round(100 * sum(b.size for b in blocks) / len(lyrics), 1)


def main():
    parser = argparse.ArgumentParser(description="Vocal intelligibility check with an installed Whisper.")
    parser.add_argument("original")
    parser.add_argument("mastered", nargs="?")
    parser.add_argument("--lyrics", help="text file with the real lyrics")
    parser.add_argument("--language", default="vi")
    parser.add_argument("--model", help="a downloaded model, such as small or large-v3")
    args = parser.parse_args()
    files = [f for f in (args.original, args.mastered) if f]
    for file in files + ([args.lyrics] if args.lyrics else []):
        if not Path(file).exists():
            sys.exit(f"File not found: {file}")

    engine = find_engine(args.model)
    if isinstance(engine, str):
        print(json.dumps({"skipped": engine}))
        return
    python, module, name, model_path = engine
    run = subprocess.run([python, __file__, "--worker", module, model_path, args.language, *files],
                         stdout=subprocess.PIPE, text=True)
    if run.returncode:
        sys.exit("Whisper failed, see the error above.")
    songs = json.loads(run.stdout.split("@@RESULT@@")[1])

    lyrics = plain_words(Path(args.lyrics).read_text(encoding="utf-8")) if args.lyrics else None
    report = {"engine": module, "model": name}
    heard = []
    for key, words in zip(["original" if args.mastered else "song", "mastered"], songs):
        heard.append(plain_words(" ".join(w for w, _, _ in words)))
        sure = [p for _, _, p in words]
        report[key] = {
            "words_heard": len(heard[-1]),
            "mean_word_confidence": round(sum(sure) / len(sure), 3) if sure else None,
            "unclear_words": [{"time": f"{int(t // 60)}:{int(t % 60):02d}", "word": w.strip(), "confidence": round(p, 2)}
                              for w, t, p in sorted(words, key=lambda x: x[2])[:10]],
        }
        if lyrics:
            report[key]["lyrics_found_pct"] = found_pct(lyrics, heard[-1])
        else:
            report[key]["text"] = " ".join(w.strip() for w, _, _ in words)
    if args.mastered and heard[0]:
        report["same_words_pct"] = found_pct(heard[0], heard[1])
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    if sys.argv[1:2] == ["--worker"]:
        transcribe(sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5:])
    else:
        main()
