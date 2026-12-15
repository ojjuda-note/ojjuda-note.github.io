#!/usr/bin/env python3
"""Build the small, deterministic Yut action cues from credited CC0 wood.

Requires Python 3, NumPy and SciPy. No network, external samples or audio model.
Run from any directory; originals are verified and never overwritten.
Optional --evidence-dir writes an audition and measurements outside the game.
"""

import argparse
import hashlib
import json
import math
from pathlib import Path
import wave

import numpy as np
from scipy import signal


ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / "games/yut/audio"
RATE = 32000
ORIGINALS = {
    "wood-ball-impact-clean.wav": "cdd312c77a6e1386bf18a728565d28bd3e80c45c",
    "wood-ball-roll-clean.wav": "15883319aa2c6a0bb1a3389b8ebdf4ebd53446f5",
}
CUES = ("step", "capture", "carry", "return", "finish", "throw")


def original(name):
    path = AUDIO / name
    raw = path.read_bytes()
    blob = hashlib.sha1(b"blob " + str(len(raw)).encode() + b"\0" + raw).hexdigest()
    if blob != ORIGINALS[name]:
        raise ValueError(f"The credited original changed: {name}")
    with wave.open(str(path), "rb") as wav:
        if wav.getnchannels() != 1 or wav.getsampwidth() != 2:
            raise ValueError("The original must remain mono PCM16")
        samples = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2") / 32768.0
        source_rate = wav.getframerate()
    common = math.gcd(RATE, source_rate)
    return signal.resample_poly(samples, RATE // common, source_rate // common)


def track(seconds):
    return np.zeros(round(seconds * RATE), dtype=np.float64)


def place(out, sound, at=0, level=1):
    start = round(at * RATE)
    end = min(len(out), start + len(sound))
    out[start:end] += level * sound[:end-start]


def fade(samples, attack=.0015, release=.025):
    out = samples.copy()
    first = min(len(out), round(attack * RATE))
    last = min(len(out), round(release * RATE))
    if first:
        out[:first] *= np.sin(np.linspace(0, np.pi / 2, first)) ** 2
    if last:
        out[-last:] *= np.cos(np.linspace(0, np.pi / 2, last)) ** 2
    return out


def band(samples, low, high):
    return signal.sosfilt(signal.butter(2, [low, high], btype="bandpass", fs=RATE, output="sos"), samples)


def noise(seconds, seed, low, high):
    out = band(np.random.default_rng(seed).standard_normal(round(seconds * RATE)), low, high)
    return out / max(np.sqrt(np.mean(out * out)), 1e-9)


def wood(sample, speed=1):
    return fade(np.interp(np.arange(0, len(sample), speed), np.arange(len(sample)), sample), release=.018)


def body(seconds, frequency, seed):
    # Inharmonic, rapidly damped modes add a hollow wooden body, not an alert tone.
    t = np.arange(round(seconds * RATE)) / RATE
    rng = np.random.default_rng(seed)
    out = np.zeros_like(t)
    for ratio, decay, level in [(1, .033, 1), (2.31, .018, .32), (3.92, .009, .11)]:
        out += level * np.sin(2 * np.pi * frequency * ratio * t + rng.uniform(-.15, .15)) * np.exp(-t / decay)
    return fade(out, attack=.0008, release=.02)


def air(seconds, seed, downward=False):
    t = np.linspace(0, 1, round(seconds * RATE))
    high, low = noise(seconds, seed, 1300, 6500), noise(seconds, seed + 1, 260, 2100)
    cross = t if downward else .45 + .2 * t
    out = ((1 - cross) * high + cross * low) * np.sin(np.pi * t) ** 2
    return fade(out, attack=.003, release=.025)


def pluck(frequency, seconds, seed):
    # Fractional-delay Karplus–Strong string: a single noisy excitation loses
    # high harmonics on every circulation. It is authored synthesis, not a
    # recording of a gayageum or a claim to reproduce a traditional instrument.
    delay = RATE / frequency - .5
    length, fraction = int(delay), delay % 1
    rng = np.random.default_rng(seed)
    pick = rng.standard_normal(length)
    pick -= np.roll(pick, max(1, round(length * .22)))
    pick = signal.lfilter([.25, .5, .25], [1], pick)
    pick -= pick.mean()
    excitation = track(seconds)
    excitation[:length] = pick / max(np.max(np.abs(pick)), 1e-9)
    denominator = np.zeros(length + 3)
    denominator[0] = 1
    denominator[length:length + 3] = -.5 * .996 * np.array([1 - fraction, 1, fraction])
    out = signal.lfilter([1], denominator, excitation)
    out = signal.sosfilt(signal.butter(2, 5800, fs=RATE, output="sos"), out)
    t = np.arange(len(out)) / RATE
    return fade(out * np.exp(-t / .62), attack=.001, release=.075)


def master(samples, peak_db):
    out = signal.sosfilt(signal.butter(2, 65, btype="highpass", fs=RATE, output="sos"), samples)
    out = fade(out, attack=.001, release=.025)
    out *= 10 ** (peak_db / 20) / max(np.max(np.abs(out)), 1e-9)
    # No hard limiter: the designed peak leaves headroom for the runtime mix.
    out[0] = out[-1] = 0
    return out


def build():
    impact, roll = original("wood-ball-impact-clean.wav"), original("wood-ball-roll-clean.wav")
    step = track(.18)
    place(step, wood(impact, 1.18), level=.95)
    place(step, body(.12, 430, 31), level=.045)

    capture = track(.33)
    place(capture, air(.12, 41, downward=True), level=.032)
    place(capture, wood(impact, 1.25), .008, .92)
    place(capture, wood(impact, .89), .062, .55)
    place(capture, body(.17, 310, 43), .062, .055)

    carry = track(.32)
    place(carry, wood(impact, 1.11), level=.75)
    place(carry, wood(impact, 1.59), .064, .60)
    place(carry, body(.13, 720, 52), .064, .05)

    returning = track(.46)
    place(returning, wood(impact, .91), level=.48)
    place(returning, air(.30, 61, downward=True), .038, .018)
    # A diminishing real roll and two lower contacts sound like a gentle retreat.
    scrape = roll[round(.76 * RATE):round(1.04 * RATE)]
    place(returning, fade(scrape, .015, .07), .052, .18)
    place(returning, wood(impact, .75), .108, .23)
    place(returning, wood(impact, .62), .22, .12)

    finish = track(1.22)
    place(finish, wood(impact, 1.02), level=.34)
    # An original D–E–G–A–B–D flourish, using a five-note scale and plucked timbre.
    for i, (frequency, at) in enumerate([(293.665, .025), (329.628, .095), (391.995, .175),
                                       (440, .265), (493.883, .355), (587.330, .455)]):
        voice = pluck(frequency, 1.22 - at, 70 + i)
        place(finish, voice, at, .38 if i < 5 else .46)
        place(finish, voice, at + .019, .025)
        place(finish, voice, at + .033, .015)

    throwing = track(.23)
    place(throwing, air(.17, 91), level=.030)
    place(throwing, wood(impact, 1.45), .008, .48)
    place(throwing, wood(impact, 1.22), .046, .29)

    return dict(zip(CUES, [master(step, -7), master(capture, -5.5), master(carry, -6.5),
                           master(returning, -7.5), master(finish, -8), master(throwing, -8)]))


def write_wav(path, samples):
    pcm = np.round(samples * 32767).astype("<i2")
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(RATE)
        wav.writeframes(pcm.tobytes())
    actual = pcm.astype(np.float64) / 32768
    peak, rms = float(np.max(np.abs(actual))), float(np.sqrt(np.mean(actual * actual)))
    return {"file": path.name, "bytes": path.stat().st_size, "seconds": len(pcm) / RATE,
            "sampleRate": RATE, "channels": 1, "peak": round(peak, 6), "peakDbfs": round(20 * np.log10(peak), 2),
            "rms": round(rms, 6), "rmsDbfs": round(20 * np.log10(rms), 2),
            "clippedSamples": int(np.count_nonzero(np.abs(actual) >= 1)),
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--evidence-dir", type=Path)
    args = parser.parse_args()
    cues, measurements = build(), []
    for name, samples in cues.items():
        measurements.append(write_wav(AUDIO / f"presentation-v2-{name}.wav", samples))
    report = {"source": "existing credited CC0 wood plus authored procedural synthesis; no new field recording",
              "files": measurements, "totalBytes": sum(item["bytes"] for item in measurements)}
    if report["totalBytes"] > 400_000:
        raise ValueError("The new audio exceeded the 400 KB budget")
    if args.evidence_dir:
        args.evidence_dir.mkdir(parents=True, exist_ok=True)
        sequence, timing, elapsed = [track(.35)], [], .35
        for name, samples in cues.items():
            timing.append({"cue": name, "start": round(elapsed, 3), "end": round(elapsed + len(samples) / RATE, 3)})
            sequence.extend([samples * .72, track(.5)])
            elapsed += len(samples) / RATE + .5
        audition = args.evidence_dir / "presentation-v2-audition.wav"
        report["audition"] = {**write_wav(audition, np.concatenate(sequence)), "timeline": timing,
                              "note": "isolated cues at 72% gain; not a device playback measurement"}
        (args.evidence_dir / "presentation-v2-audio-report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
