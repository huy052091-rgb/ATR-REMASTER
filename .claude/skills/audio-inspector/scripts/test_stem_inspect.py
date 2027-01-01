"""Stems with a known fault, and healthy ones. Run like test_audio_inspect.py."""
import unittest

import numpy as np

import audio_inspect as ai
import stem_inspect as si

RATE = si.RATE
SECONDS = 90
T = np.arange(RATE * SECONDS) / RATE
RNG = np.random.default_rng(3)


def noise():
    return RNG.normal(0, 0.05, (2, len(T)))


SINGING = ((T % 6) < 4) * 1.0  # four seconds of voice, two of rest
BACKING = noise() * (0.6 + 0.4 * (T > 45))  # the second half is a louder section
VOICE = noise() * SINGING


def duck(vocals, no_vocals, original=None):
    return si.ducking(vocals, no_vocals, original)


class Ducking(unittest.TestCase):
    def test_healthy_stems_at_any_voice_level(self):
        for db in (-6, 0, 3, 6):
            voice = VOICE * 10 ** (db / 20)
            self.assertEqual(duck(voice, BACKING, voice + BACKING)["verdict"], "no_ducking_evidence", db)
        self.assertEqual(duck(VOICE, BACKING)["verdict"], "no_ducking_evidence")

    def test_real_ducking_at_any_voice_level(self):
        for db in (-6, 0, 3, 6):
            for lost in (4, 6):
                voice = VOICE * 10 ** (db / 20)
                kept = np.where(SINGING, 10 ** (-lost / 20), 1)
                gone = duck(voice, BACKING * kept, voice + BACKING)
                self.assertEqual(gone["verdict"], "likely_ducking", (db, lost))
                self.assertAlmostEqual(gone["lost_under_voice_db"], lost, delta=0.7)
                bled = duck(voice + BACKING * (1 - kept), BACKING * kept, voice + BACKING)
                self.assertEqual(bled["verdict"], "likely_ducking", (db, lost))
        slight = duck(VOICE, BACKING * np.where(SINGING, 10 ** (-2.4 / 20), 1), VOICE + BACKING)
        self.assertEqual(slight["verdict"], "possible_ducking")

    def test_mix_that_makes_room_for_the_voice_is_not_a_fault(self):
        roomy = BACKING * np.where(SINGING, 0.6, 1)
        result = duck(VOICE, roomy, VOICE + roomy)
        self.assertEqual(result["verdict"], "no_ducking_evidence")
        self.assertGreater(result["local_dip_db"], 3)
        self.assertEqual(duck(VOICE, roomy)["verdict"], "possible_ducking")

    def test_vocal_stem_saved_at_another_gain(self):
        result = duck(VOICE * 0.5, BACKING, VOICE + BACKING)
        self.assertEqual(result["verdict"], "no_ducking_evidence")
        self.assertAlmostEqual(result["vocal_gain_correction_db"], 6, delta=0.3)


class Final(unittest.TestCase):
    def test_pumping(self):
        self.assertEqual(si.pumping(BACKING, BACKING * 2)["verdict"], "steady_gain")
        moving = 10 ** (3 * np.sin(2 * np.pi * T / 20) / 20)
        self.assertEqual(si.pumping(BACKING, BACKING * moving)["verdict"], "likely_pumping")
        one_jump = np.where((T > 40) & (T < 44), 1.8, 1)
        self.assertEqual(si.pumping(BACKING, BACKING * one_jump)["verdict"], "likely_pumping")

    def test_report_flags(self):
        final = np.concatenate([np.zeros((2, RATE // 2)), BACKING], axis=1)  # half a second late
        final[1] *= 0.7
        final[:, RATE * 30:RATE * 32] = 0
        files = {"original": (VOICE + BACKING, RATE), "vocals": (VOICE, RATE), "no_vocals": (BACKING, RATE),
                 "final": (final, RATE)}
        facts, _, pump, flags, _ = si.inspect(files)
        self.assertEqual(pump["source"], "no_vocals")
        self.assertAlmostEqual(facts["final"]["late_vs_original_ms"], 500, delta=1)
        self.assertIn("final: silent from 0:30 to 0:32", flags)
        self.assertTrue(any("left channel is 3.1 dB louder" in flag for flag in flags), flags)

    def test_silence_at_the_edges(self):
        song = np.full((2, RATE * 10), 0.5)
        song[:, :RATE] = song[:, RATE * 4:RATE * 6] = song[:, RATE * 9:] = 0
        self.assertEqual(ai.silences(song, RATE), [
            {"start_s": 0, "end_s": 1, "where": "start"},
            {"start_s": 4, "end_s": 6, "where": "inside"},
            {"start_s": 9, "end_s": 10, "where": "end"}])


if __name__ == "__main__":
    unittest.main()
