#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
jplingo 单词高低音 TTS 服务（第二期）

GET /tts/word?reading=はし&accent=2[&v=1]  →  audio/wav（44.1kHz mono）
GET /healthz                              →  JSON 状态

做什么：
  1. 用与 jplingo APK 相同的 Supertonic-3 int8 模型合成单词（sherpa-onnx）；
  2. 用 WORLD 声码器只改 F0（保留音色、音长、拍内原始起伏）：
       高音（一声）≈ 1.30× 基准 F0 高平微拱
       低音（三声）≈ 0.72–0.88× 基准 F0 轻降
     （与 D:\my-project\tts-samples\pitch-test-tone-natural 试听版同一算法）
  3. 结果按 (reading, accent, 参数, 算法版本) 哈希缓存到磁盘，之后直接返回。

环境变量：
  TTS_MODEL_DIR        Supertonic-3 模型目录（7 个文件；默认 /models/supertonic）
  WORD_TTS_CACHE_DIR   磁盘缓存目录（默认 /data/cache）
  WORD_TTS_HOST        监听地址（默认 127.0.0.1；Docker 里设 0.0.0.0）
  WORD_TTS_PORT        端口（默认 8787）
  WORD_TTS_SID         语者（默认 9）
  WORD_TTS_STEPS       扩散步数（默认 6）
  WORD_TTS_SPEED       语速（默认 1.0）

依赖：numpy、sherpa-onnx==1.13.8、pyworld==0.3.5（见 requirements.txt）
"""
import hashlib
import json
import os
import re
import sys
import threading
import time
import unicodedata
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

import numpy as np

try:
    import sherpa_onnx
    import pyworld as pw
except Exception as exc:  # 启动时缺依赖给出明确提示
    print(f"[word-tts] 缺少依赖：{exc}（pip install -r requirements.txt）", file=sys.stderr)
    raise

ALGO_VERSION = "natural-v1"
FRAME_MS = 5.0
SMALL = set("ぁぃぅぇぉゃゅょゎゕゖァィゥェォャュョヮヵヶ")
READING_RE = re.compile(r"^[ぁ-ゖァ-ヺー]+$")
MODEL_FILES = [
    "duration_predictor.int8.onnx",
    "text_encoder.int8.onnx",
    "vector_estimator.int8.onnx",
    "vocoder.int8.onnx",
    "tts.json",
    "unicode_indexer.bin",
    "voice.bin",
]
MAX_MORAS = 16


def split_moras(reading: str):
    out = []
    for ch in reading:
        if ch in ("ー", "ｰ"):
            out.append(ch)
        elif ch in SMALL and out:
            out[-1] += ch
        else:
            out.append(ch)
    return out


def high_flags(accent: int, n: int):
    return [(i > 0) if accent <= 0 else ((i == 0) if accent == 1 else (1 <= i < accent)) for i in range(n)]


def contour(high: bool, phase: float, decl: float) -> float:
    """相对 base F0 的目标倍率；decl＝0..1 的句内位置（轻微下倾）。"""
    d = 1.0 - 0.045 * decl
    if high:
        # 一声：高平微拱 1.28 → 1.34 → 1.29
        if phase < 0.5:
            r = 1.28 + 0.06 * (phase / 0.5)
        else:
            r = 1.34 - 0.05 * ((phase - 0.5) / 0.5)
        return r * d
    # 三声（轻）：0.88 → 0.72 → 0.80（谷底在 45%）
    if phase < 0.45:
        r = 0.88 - 0.16 * (phase / 0.45)
    else:
        r = 0.72 + 0.08 * ((phase - 0.45) / 0.55)
    return r * d


def adjust_pitch(samples: np.ndarray, sr: int, reading: str, accent: int) -> np.ndarray:
    """用 WORLD 只改 F0：保留每拍内部的原始 F0 起伏，把整拍平移到目标高/低档位。"""
    n = len(split_moras(reading))
    flags = high_flags(accent, n)
    f0, t = pw.harvest(samples, sr, f0_floor=60.0, f0_ceil=600.0, frame_period=FRAME_MS)
    sp = pw.cheaptrick(samples, f0, t, sr)
    ap = pw.d4c(samples, f0, t, sr)
    hop = int(sr * FRAME_MS / 1000.0)
    rms = np.array([np.sqrt(np.mean(samples[i:i + hop] ** 2)) for i in range(0, len(samples) - hop + 1, hop)])
    if len(rms) < len(f0):
        rms = np.pad(rms, (0, len(f0) - len(rms)), mode="edge")
    rms = rms[: len(f0)]
    th = max(0.010, 0.06 * float(rms.max())) if len(rms) else 0.01
    active = np.where(rms > th)[0]
    if len(active) < 10:
        active = np.where(f0 > 0)[0]
    if len(active) < 2:
        return samples
    a0, a1 = int(active[0]), int(active[-1])
    base = float(np.median(f0[f0 > 0])) if (f0 > 0).any() else 180.0
    bounds = [int(round(a0 + (a1 - a0 + 1) * i / n)) for i in range(n + 1)]
    mora_med = []
    for mi in range(n):
        seg = f0[bounds[mi]:bounds[mi + 1]]
        seg = seg[seg > 0]
        mora_med.append(float(np.median(seg)) if len(seg) >= 3 else base)
    new_f0 = f0.copy()
    for mi in range(n):
        i0, i1 = bounds[mi], bounds[mi + 1]
        m = mora_med[mi] or base
        for i in range(i0, min(i1, len(f0))):
            if f0[i] <= 0:
                new_f0[i] = 0.0
                continue
            phase = (i - i0) / max(1, (i1 - i0))
            decl = mi / max(1, n - 1)
            target = base * contour(flags[mi], min(0.999, max(0.0, phase)), decl)
            new_f0[i] = f0[i] / m * target
    new_f0[:a0] = 0.0
    new_f0[a1 + 1:] = 0.0
    nz = new_f0 > 0
    if nz.any():
        k = np.ones(9) / 9.0
        pad = np.pad(new_f0, (4, 4), mode="edge")
        sm = np.convolve(pad, k, mode="valid")
        new_f0[nz] = np.maximum(sm[nz], 1.0)
    return pw.synthesize(new_f0, sp, ap, sr, frame_period=FRAME_MS)


class WordTtsEngine:
    def __init__(self):
        self.model_dir = os.environ.get("TTS_MODEL_DIR", "/models/supertonic")
        self.cache_dir = os.environ.get("WORD_TTS_CACHE_DIR", "/data/cache")
        self.sid = int(os.environ.get("WORD_TTS_SID", "9"))
        self.steps = int(os.environ.get("WORD_TTS_STEPS", "6"))
        self.speed = float(os.environ.get("WORD_TTS_SPEED", "1.0"))
        os.makedirs(self.cache_dir, exist_ok=True)
        # RLock：get_audio 持锁时会调用 _load()，而 _load 也要拿同一把锁
        self._lock = threading.RLock()
        self._tts = None

    def _load(self):
        if self._tts is not None:
            return self._tts
        with self._lock:
            if self._tts is not None:
                return self._tts
            missing = [f for f in MODEL_FILES if not os.path.isfile(os.path.join(self.model_dir, f))]
            if missing:
                raise RuntimeError(f"模型目录 {self.model_dir} 缺少文件：{missing}")
            m = self.model_dir
            sup = sherpa_onnx.OfflineTtsSupertonicModelConfig(
                duration_predictor=os.path.join(m, "duration_predictor.int8.onnx"),
                text_encoder=os.path.join(m, "text_encoder.int8.onnx"),
                vector_estimator=os.path.join(m, "vector_estimator.int8.onnx"),
                vocoder=os.path.join(m, "vocoder.int8.onnx"),
                tts_json=os.path.join(m, "tts.json"),
                unicode_indexer=os.path.join(m, "unicode_indexer.bin"),
                voice_style=os.path.join(m, "voice.bin"),
            )
            cfg = sherpa_onnx.OfflineTtsConfig(
                model=sherpa_onnx.OfflineTtsModelConfig(supertonic=sup, num_threads=2, debug=False)
            )
            t0 = time.time()
            self._tts = sherpa_onnx.OfflineTts(cfg)
            print(f"[word-tts] 模型已加载 {time.time() - t0:.2f}s  sample_rate={self._tts.sample_rate}", flush=True)
            return self._tts

    def warmup(self):
        try:
            self._load()
            return True
        except Exception as exc:
            print(f"[word-tts] 预热失败：{exc}", file=sys.stderr, flush=True)
            return False

    def cache_key(self, reading: str, accent: int) -> str:
        raw = "|".join(
            [ALGO_VERSION, str(self.sid), str(self.steps), f"{self.speed:.3f}", reading, str(accent)]
        )
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    def get_audio(self, reading: str, accent: int) -> bytes:
        """返回完整 WAV 字节（命中缓存则直接读盘）。"""
        path = os.path.join(self.cache_dir, self.cache_key(reading, accent) + ".wav")
        if os.path.isfile(path):
            return open(path, "rb").read()
        # 合成是 CPU 密集且 sherpa OfflineTts 实例不适合并发调用：串行化
        with self._lock:
            if os.path.isfile(path):
                return open(path, "rb").read()
            tts = self._load()
            # 孤立单假名「は」会被引擎读成 ba：与 App 的 jpTtsText.ts 保持一致，用同音字「歯」
            synth_text = "歯" if reading == "は" else reading
            g = sherpa_onnx.GenerationConfig()
            g.sid = self.sid
            g.speed = self.speed
            g.num_steps = self.steps
            g.extra = {"lang": "ja"}
            t0 = time.time()
            a = tts.generate(synth_text, g)
            samples = np.asarray(a.samples, dtype=np.float64)
            sr = a.sample_rate
            y = adjust_pitch(samples, sr, reading, accent)
            pcm = (np.clip(y, -1.0, 1.0) * 32767.0).astype("<i2").tobytes()
            tmp = path + f".tmp-{os.getpid()}-{threading.get_ident()}"
            with wave.open(tmp, "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(sr)
                w.writeframes(pcm)
            os.replace(tmp, path)
            print(
                f"[word-tts] 合成 {reading} accent={accent} {len(y)/sr:.2f}s 耗时 {time.time()-t0:.2f}s → {os.path.basename(path)}",
                flush=True,
            )
            return open(path, "rb").read()


ENGINE: WordTtsEngine | None = None


class Handler(BaseHTTPRequestHandler):
    server_version = "jplingo-word-tts/1.0"

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")

    def _json(self, code: int, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.send_header("Access-Control-Max-Age", "86400")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/") or "/"
        if path in ("/healthz", "/health"):
            self._json(200, {"ok": True, "engine_loaded": bool(ENGINE and ENGINE._tts is not None)})
            return
        if path not in ("/tts/word", "/word"):
            self._json(404, {"error": "not found"})
            return
        if ENGINE is None:
            self._json(503, {"error": "engine not initialized"})
            return
        q = parse_qs(parsed.query)
        reading = unicodedata.normalize("NFKC", (q.get("reading") or [""])[0]).strip()
        reading = re.sub(r"\s+", "", reading)
        if not reading or len(reading) > 48 or not READING_RE.match(reading):
            self._json(400, {"error": "invalid reading（仅接受假名/ー）"})
            return
        moras = split_moras(reading)
        if not moras or len(moras) > MAX_MORAS:
            self._json(400, {"error": f"reading 太长（最多 {MAX_MORAS} 拍）"})
            return
        try:
            accent = int((q.get("accent") or ["-1"])[0])
        except ValueError:
            accent = -1
        if accent < 0 or accent > len(moras):
            self._json(400, {"error": f"invalid accent（应为 0..{len(moras)}）"})
            return
        try:
            data = ENGINE.get_audio(reading, accent)
        except Exception as exc:
            print(f"[word-tts] 合成失败 reading={reading} accent={accent}: {exc}", file=sys.stderr, flush=True)
            self._json(500, {"error": "synthesis failed"})
            return
        self.send_response(200)
        self.send_header("Content-Type", "audio/wav")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        self.send_header("X-Content-Type-Options", "nosniff")
        self._cors()
        self.end_headers()
        try:
            self.wfile.write(data)
        except BrokenPipeError:
            pass

    def log_message(self, fmt, *args):
        print("[word-tts] " + (fmt % args), flush=True)


def main():
    global ENGINE
    ENGINE = WordTtsEngine()
    host = os.environ.get("WORD_TTS_HOST", "127.0.0.1")
    port = int(os.environ.get("WORD_TTS_PORT", "8787"))
    ENGINE.warmup()  # 启动时加载模型；失败不退出，请求时会再次尝试/报 500
    httpd = ThreadingHTTPServer((host, port), Handler)
    print(f"[word-tts] listening http://{host}:{port}  model={ENGINE.model_dir} cache={ENGINE.cache_dir}", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
