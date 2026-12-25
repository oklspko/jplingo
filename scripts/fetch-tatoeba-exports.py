#!/usr/bin/env python3
"""
下载 Tatoeba 的日文/中文句子导出并解压为 TSV，供 build-word-examples.mjs 使用。

数据来源（每周六更新）：
  https://downloads.tatoeba.org/exports/per_language/jpn/
  https://downloads.tatoeba.org/exports/per_language/cmn/

Tatoeba 句子文本采用 CC BY 2.0 FR；作者与许可证信息会随例句一起写入
public/dict/word-examples.json，并在词库卡片层展示归属。

只使用 Python 标准库（urllib + bz2），不抓取站内搜索结果页，避免触发 Tatoeba 的
爬虫限速/禁止路径。

用法：
  python scripts/fetch-tatoeba-exports.py --out .cache/tatoeba
  python scripts/fetch-tatoeba-exports.py --out .cache/tatoeba --force
"""

from __future__ import annotations

import argparse
import bz2
import json
import os
import shutil
import sys
import tempfile
import urllib.request
from pathlib import Path

SOURCES = {
    "jpn_sentences_detailed.tsv.bz2": "https://downloads.tatoeba.org/exports/per_language/jpn/jpn_sentences_detailed.tsv.bz2",
    "cmn_sentences_detailed.tsv.bz2": "https://downloads.tatoeba.org/exports/per_language/cmn/cmn_sentences_detailed.tsv.bz2",
    "jpn-cmn_links.tsv.bz2": "https://downloads.tatoeba.org/exports/per_language/jpn/jpn-cmn_links.tsv.bz2",
}


def download(url: str, dest: Path) -> str:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "jplingo-word-examples/1.0 (+https://jplingo.cn)"},
    )
    with urllib.request.urlopen(req, timeout=180) as resp, dest.open("wb") as out:
        shutil.copyfileobj(resp, out, length=1024 * 1024)
        return resp.headers.get("Last-Modified", "")


def decompress(src: Path, dst: Path) -> None:
    with bz2.open(src, "rb") as fi, dst.open("wb") as fo:
        shutil.copyfileobj(fi, fo, length=1024 * 1024)


def is_fresh(src: Path, dst: Path) -> bool:
    return dst.exists() and dst.stat().st_size > 0 and dst.stat().st_mtime >= src.stat().st_mtime


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--out",
        default=os.path.join(tempfile.gettempdir(), "jplingo-tatoeba-exports"),
        help="下载缓存目录（默认系统临时目录）",
    )
    parser.add_argument("--force", action="store_true", help="重新下载并解压已有文件")
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    meta = {}
    meta_path = out / "meta.json"
    if meta_path.exists():
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            meta = {}

    for name, url in SOURCES.items():
        bz = out / name
        tsv = out / name[: -len(".bz2")]
        url_key = url
        if args.force or not bz.exists() or bz.stat().st_size == 0:
            print(f"download {name} ...", flush=True)
            last_modified = download(url, bz)
            meta[url_key] = {"lastModified": last_modified, "bytes": bz.stat().st_size}
        if args.force or not is_fresh(bz, tsv):
            print(f"decompress {name} -> {tsv.name} ...", flush=True)
            decompress(bz, tsv)
        else:
            print(f"cached {tsv.name} ({tsv.stat().st_size} bytes)", flush=True)

    meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"done: {out}")
    print("license: Tatoeba sentence text is CC BY 2.0 FR (https://creativecommons.org/licenses/by/2.0/fr/)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
