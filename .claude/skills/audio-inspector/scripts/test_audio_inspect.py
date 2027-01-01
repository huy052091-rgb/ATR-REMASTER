"""Known signals with known answers. Run: ~/.cache/audio-inspector/venv/bin/python test_audio_inspect.py"""
import unittest

import numpy as np

import audio_inspect as ai

RATE = 48000
T = np.arange(RATE * 5) / RATE


def stereo(left, right=None):
    return np.array([left, left if right is None else right], dtype=np.float32)


class KnownSignals(unittest.TestCase):
    def test_loudness_matches_the_ebu_reference_tone(self):
        tone = 10 ** (-23 / 20) * np.sin(2 * np.pi * 1000 * T)  # EBU Tech 3341, case 1
        self.assertAlmostEqual(ai.integrated_lufs(stereo(tone), RATE), -23, delta=0.1)
        self.assertAlmostEqual(ai.integrated_lufs(stereo(tone)[:1], RATE), -23, delta=0.1)

    def test_true_peak_sees_between_the_samples(self):
        tone = np.sin(2 * np.pi * RATE / 4 * T + np.pi / 4)  # samples only reach -3 dBFS
        fade = np.minimum(1, np.minimum(T, T[::-1]) * 10)
        self.assertAlmostEqual(ai.true_peak_db(stereo(tone * fade)), 0, delta=0.2)

    def test_clipping(self):
        tone = np.sin(2 * np.pi * 100 * T)
        self.assertEqual(ai.flat_tops(stereo(0.5 * tone)), 0)
        self.assertGreater(ai.flat_tops(stereo(np.clip(2 * tone, -0.9, 0.9))), 100)

    def test_stereo_phase(self):
        noise = np.random.default_rng(1).normal(0, 0.1, len(T))
        self.assertEqual(ai.stereo_report(stereo(noise), RATE)["correlation"], 1)
        flipped = ai.stereo_report(stereo(noise, -noise), RATE)
        self.assertEqual(flipped["correlation"], -1)
        self.assertLess(flipped["vocal_band_mono_loss_db"], -40)

    def test_diagnosis_finds_the_boosted_band(self):
        rng = np.random.default_rng(1)
        shape = np.fft.rfft(rng.normal(0, 1, len(T)))
        freqs = np.fft.rfftfreq(len(T), 1 / RATE)
        shape /= np.maximum(freqs, 20) ** 0.9

        def verdict(low, high, gain):
            shaped = shape * np.where((freqs >= low) & (freqs < high), 10 ** (gain / 20), 1)
            song = np.fft.irfft(shaped, len(T))
            return ai.app_diagnosis(ai.app_tone(stereo(song / np.abs(song).max()), RATE), -14, -2)

        plain = verdict(0, 1, 0)
        self.assertEqual((plain["mud"], plain["harsh"], plain["width"]), ("clean", "smooth", "mono"))
        self.assertEqual(verdict(250, 350, 8)["mud"], "heavy")
        self.assertEqual(verdict(6500, 10000, 15)["harsh"], "harsh")


if __name__ == "__main__":
    unittest.main()
