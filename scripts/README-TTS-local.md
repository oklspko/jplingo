# jplingo 语音方案（本地 Style-Bert-VITS2 预生成）部署说明

用**本地开源的 Style-Bert-VITS2** 预生成课程读音（`public/audio/*.mp3` + `manifest.json`）。Style-Bert-VITS2 是日语开源里最接近真人的方案，前端 `useJpSound.ts` 零改动（`kana → 文件名` 映射不变）。

> 2026-12-25：讯飞方案已清理（脚本 / 密钥 / README 全删），只保留这一条预生成路线。
> 本机部署位置：`D:\my-project\Style-Bert-VITS2`（venv 用 Python 3.12），部署踩的坑见文末。

## 原理

- `scripts/generate-tts-local.cjs` 遍历 `public/courses/**/*.json`，把每条 `kana`（去空白后）POST 到本地 Style-Bert-VITS2 的 `/voice` 接口，拿到 WAV，用 ffmpeg 转成 MP3 写入 `public/audio/`，并生成 `public/audio/manifest.json`（`kana → 文件名` 映射）。
- 前端 `useJpSound.ts` 优先按 `kana` 查 manifest 播放 `/audio/*.mp3`；查不到自动退回浏览器 TTS 兜底（与现在一致）。

## 一、准备合成环境（一次性）

Style-Bert-VITS2 需要 Python + PyTorch。**建议用 GPU**（合成 10601 句约 30~60 分钟）；纯 CPU 也能跑但约 1~3 秒/句，全量要数小时。任选其一：

### 方案 1：租 GPU（推荐）

autoDL / 矩池云 等平台选一张最便宜的卡（如 2080Ti / 3090，¥1~3/小时），镜像选「PyTorch」即可。

### 方案 2：本地机器

Windows / Linux / WSL 均可，有一块 N 卡最佳；没卡就用 CPU（慢）。

### 安装

```bash
git clone https://github.com/litagin02/Style-Bert-VITS2.git
cd Style-Bert-VITS2
python -m venv venv && source venv/bin/activate   # Windows: venv\Scripts\activate
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu121   # 有 N 卡；无卡去掉 --index-url
pip install -r requirements.txt
sudo apt install ffmpeg    # 转 MP3 用；Windows 去 ffmpeg.org 下并加进 PATH
```

> GPU 版 torch 的 `--index-url` 按你的 CUDA 版本选（cu118/cu121/cu124），具体见 PyTorch 官网。

## 二、选模型与发音人

1. **下载日语模型**：默认仓库自带 jvnv 系列日语发音人，也常用社区预训练的日语模型（如 HuggingFace 上的 `Style-Bert-VITS2` 日语模型，放到 `model_assets/` 下）。首次运行会自动下载默认模型。
2. **启动 API 服务**（在 Style-Bert-VITS2 目录里）：

   ```bash
   python server_fastapi.py
   # 默认 http://127.0.0.1:5000，可浏览器打开 /docs 看接口
   ```

3. **列出模型与发音人**（回 jplingo 目录）：

   ```bash
   node scripts/generate-tts-local.cjs --list
   ```

   记下要用的 `model_id` 和 `speaker_id`（发音人音色可在 Style-Bert-VITS2 的网页 UI 里先试听确认）。

## 三、配置

在 `scripts/.tts-local.env`（新建，已被 .gitignore 忽略）写入：

```ini
SBV2_URL=http://127.0.0.1:5000
SBV2_MODEL_ID=0
SBV2_SPEAKER_ID=0
SBV2_LENGTH=1.0
```

> `SBV2_LENGTH` 是语速：1.0 正常、>1 变慢、<1 变快。其余可选：`SBV2_SDP_RATIO`（表现力，默认 0.2）、`SBV2_NOISE`、`SBV2_NOISEW`。

## 四、先试听一句，验证可用

```bash
node scripts/generate-tts-local.cjs --test "こんにちは"
```

成功会生成 `scripts/test-local.mp3`，能正常播放、音色满意即可。

## 五、全量生成

```bash
node scripts/generate-tts-local.cjs
```

- 约 10812 条唯一读音，输出到 `public/audio/`。
- 支持**续传**：中断后重跑会跳过已存在的文件（省钱省时）。
- 小范围试跑：`node scripts/generate-tts-local.cjs --limit 20`。
- 换音色后强制重合成：`--force`。
- 有少量失败项时，再跑一次即可补上。

## 六、构建并部署

```bash
npm run build
```

`public/audio/` 会被 Nuxt 一并复制到 `.output/public/audio/`，随静态站一起发布（EdgeOne Pages 直接托管即可），前端零改动。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| `连接失败` | 确认 `server_fastapi.py` 已启动、`SBV2_URL` 端口正确 |
| `HTTP 422` / 返回非音频 | 打开 `{SBV2_URL}/docs` 核对参数名；`model_id`/`speaker_id` 必须是 int，超出范围会报「model_id 不存在」 |
| 文本超长报错 | 默认单次上限 100 字符，改 Style-Bert-VITS2 的 `config.yml` 里 `server.limit` |
| `ffmpeg 转换失败` | 确认 ffmpeg 在 PATH 里（`ffmpeg -version`） |
| 音色不满意 | 换一个发音人（`--list` 看 `speaker_id`），改 `.tts-local.env` 后 `--force` 重跑 |
| 想保留 WAV 不转 MP3 | 脚本暂固定转 MP3；体积上 MP3（48kbps 单声道）比 WAV 小约 10 倍，不建议保留 WAV |


---

## 附：2026-12-25 本机部署实录（Windows 10 + RTX 2060 6GB）

> 部署位置：`D:\my-project\Style-Bert-VITS2`（venv 在 `venv\`，Python 3.12）。

1. **克隆**（GitHub 直连超时）：`git clone https://gh-proxy.com/https://github.com/litagin02/Style-Bert-VITS2.git`
2. **torch cu121**：官方源 / pip 都慢且会超时 →
   - 阿里云镜像的目录页不是 pip 索引（`https://mirrors.aliyun.com/pytorch-wheels/cu121/`）→ 不能 `--index-url`
   - 用 `curl -L -C -` 断点续传下 wheel：`.../torch-2.3.1%2Bcu121-cp312-cp312-win_amd64.whl`（2423 MB）
   - 下载的文件要改回 wheel 原名 `torch-2.3.1+cu121-cp312-cp312-win_amd64.whl` 再 `pip install --no-deps <file>`；`torchaudio` 同样（`--no-deps`，否则它会去 PyPI 找 `torch==2.3.1+cu121` 找不到 ✗）
   - 不要 `--extra-index-url` 混 PyPI：pip 会挑成 `2.3.1+cpu`（CUDA 不可用 ✗）
3. **其余依赖**：`pip install -r requirements-infer.txt -i https://pypi.tuna.tsinghua.edu.cn/simple`
   - 要 **`pip install "transformers==4.44.2"`**：当时 PyPI 最新 5.x 要求 torch ≥ 2.6 → 会直接禁用 torch（`Disabling PyTorch because PyTorch >= 2.6 is required`）服务卡死 ✗
   - **`pip install "setuptools<81"`**：`pyopenjtalk` import `pkg_resources`，setuptools 84 已经移除它
   - 同时会装 `huggingface-hub 0.36.2` / `tokenizers 0.19.1`（transformers 4.44 的依赖）
4. **ffmpeg**：`pip install imageio-ffmpeg` → 把 `venv\Lib\site-packages\imageio_ffmpeg\binaries\ffmpeg-win-x86_64-*.exe` 复制成 `Style-Bert-VITS2\bin\ffmpeg.exe`，运行时把 `bin` 加进 PATH
5. **模型**：`set HF_ENDPOINT=https://hf-mirror.com` → `python initialize.py --only_infer`
   - 下 `bert/` 6 个 BERT（日语 deberta-v2：1258MB + onnx 623MB；chinese-roberta；deberta-v3-large）+ `model_assets/`：jvnv-F1/F2/M1/M2、koharune-ami、amitaro
6. **pyopenjtalk 词典**（最大的坑）：
   - `pyopenjtalk` 发现 `open_jtalk_dic_utf_8-1.11` 目录不存在时会**从 GitHub 下载**（被墙 → 卡死）；而且它 `urlretrieve` 到自带的 `dic.tar.gz` 上，会把带的那份截断 ✗
   - 解决：`curl -L -o open_jtalk_dic.tar.gz https://gh-proxy.com/https://github.com/r9y9/open_jtalk/releases/download/v1.11.1/open_jtalk_dic_utf_8-1.11.tar.gz`（22.6MB）→ 解压到 `venv\Lib\site-packages\pyopenjtalk\`（出现 `open_jtalk_dic_utf_8-1.11/` 目录即可；之后 `exists()` 为真就不会再下载）
   - 另外 `style_bert_vits2\nlp\japanese\pyopenjtalk_worker\worker_client.py` 的 socket 超时 60s → 改 `sock.settimeout(600)`；之前超时崩溃留下的旧 worker 进程要先杀掉（`Get-CimInstance Win32_Process -Filter "Name='python.exe'"` → `Stop-Process -Id … -Force`）—— 否则 `initialize_worker` 会连上那个卡死的旧 worker 继续挂住 ✗
7. **服务**：`venv\Scripts\python.exe server_fastapi.py` → `http://127.0.0.1:5000`（`/models/info` 200 ✓；`/docs` 可看接口）
8. **API 修正（脚本已改）**：当前 `server_fastapi.py` 的 `/voice` 取的是 **query 参数**（不是 JSON body）：
   `POST /voice?text=…&model_id=1&speaker_id=0&language=JP&sdp_ratio=0.2&noise=0.6&noisew=0.8&length=1.0&auto_split=false`
   （旧脚本发 JSON + `line_split` → 422 `text: Field required`）。`generate-tts-local.cjs` 的 `sbv2Tts` 已改成 URLSearchParams ✓
9. **发音人**（`--list`）：`0 amitaro` · `1 jvnv-F1-jp` · `2 jvnv-F2-jp` · `3 jvnv-M1-jp` · `4 jvnv-M2-jp` · `5 koharune-ami`（每个 spk2id 都是 0）
   - 本次选 **model_id=1（jvnv-F1-jp）+ speaker_id=0**，`LENGTH=1.0` `SDP_RATIO=0.2`
10. **实测**：`--force --limit 20` → 5.5s（≈0.28s/条）→ 全量 10812 条约 50 分钟
11. `public/audio/manifest.json` 是 `kana → md5(kana).mp3`，文件名与旧的相同 → `--force` 原地覆盖旧 mp3 ✓
