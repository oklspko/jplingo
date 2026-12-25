# 第二期部署方案：单词高低音 TTS

> 范围：仅**词库卡片（/jp-words）的单词发音**按字典アクセント做自然 F0 调整。句子、例句、游戏、学习页发音不走该服务。
> 默认关闭：`NUXT_PUBLIC_WORD_TTS_URL` 为空时，行为与 v1.2.60 完全一致。
> 本方案只部署第二期，不包含之前未提交的输入框修复等其它改动；那些应单独提交/发布。

## 0. 当前状态（上线前必读）

- `main` / `origin/main` 当前为 `b2014132`（v1.2.60，只含第一期音调标注 + 助词读音修正）。
- 第二期代码**只在本机工作区，尚未 commit / push**，需要先提交并推送到 `main` 后才能部署。
  - 服务端：`self-host/word-tts/word_tts_server.py`、`Dockerfile`、`requirements.txt`
  - compose / 网关：`self-host/docker-compose.yml`（新增 `word-tts` 服务与 `word-tts-cache` 卷）、`self-host/Caddyfile`（`handle /tts/word*`）
  - 前端：`app/utils/jpWordPitchAudio.ts`、`app/composables/jp/useJpSound.ts`（`speakJapaneseWord`）、`app/pages/jp-words/index.vue`（`speakCard` 优先远程）、`nuxt.config.ts`（`wordTtsUrl`）
  - 构建：`.github/workflows/build-apk.yml`（注入 `NUXT_PUBLIC_WORD_TTS_URL`）
  - 文档与测试：`DEPLOY.md`、`tests/offline-tts/spec-sound.ts`、`tests/offline-tts/run.cjs`
- 上线顺序：**先服务端 → 验证接口 → 再配置构建变量 → 出新版**。服务端没准备好前，不要设置前端变量（否则每次点词卡会等最多 3 秒才回退）。
- 语音默认已设为已试听参数：`WORD_TTS_SID=9`、`WORD_TTS_STEPS=6`、`WORD_TTS_SPEED=1.0`（服务端代码、Dockerfile、compose 均默认 9/6，**无需手动改配置**）。缓存键包含 sid/steps，切换参数会自动重新合成；如需覆盖，可设置 `WORD_TTS_SID` / `WORD_TTS_STEPS` 环境变量。

## 1. 架构与前提

```
APK/网页词卡 speakCard
  └─ speakJapaneseWord(reading, accent, baseUrl)
       ├─ GET https://api.jplingo.cn/tts/word?reading=はし&accent=2&v=1   （配置了 NUXT_PUBLIC_WORD_TTS_URL）
       │    └─ Caddy → word-tts:8787 → Supertonic-3 + WORLD F0 调整 → 磁盘缓存 WAV
       │        成功：audio 直接播放，不再调原发音链
       └─ 任何失败/超时 3 秒 → speakJapanese 原链（离线引擎 → 系统 TTS → 浏览器 TTS）
```

前提：

- 已有自托管后端 `api.jplingo.cn`（Docker Compose + Caddy，443 已启用）。
- 建议服务器至少 **2 核 / 2GB 可用内存**，可用磁盘 ≥ **1.5GB**（模型约 123MiB + 缓存）。
- 本机/服务器可下载 GitHub Release（或已把模型包传到服务器）。
- Docker 构建需要联网安装 `numpy`、`sherpa-onnx==1.13.8`、`pyworld==0.3.5`；首次构建需编译 pyworld（约 2–5 分钟）。
- 无需数据库迁移、无需新密钥；Caddy 只需增加一条反代路由。

## 2. 阶段一：提交并推送第二期代码（不发布版）

在开发机 `D:\my-project\jplingo`：

```bash
# 确认只把第二期的改动分开提交（不要带上其它未提交的输入框修复/文档）
git status --short
# 逐个 add 第二期相关文件（含 self-host、app、tests、workflow、DEPLOY.md），提交
git add <第二期文件列表>
git commit -m "feat(tts): 词卡高低音按需 TTS 服务（第二期）"
git push origin main
```

可选：先在本地跑一次：

```bash
node tests/offline-tts/run.cjs     # 本机 Windows 需要允许 esbuild 派生子进程
```

> 如果不想把第二期推到主干，可先在分支验证，再合并；下面的 VPS 命令需要能拉到含第二期代码的提交。

## 3. 阶段二：服务器准备模型

宿主机 `/opt/jplingo/models/supertonic/` 需要直接放 7 个文件：
`duration_predictor.int8.onnx`、`text_encoder.int8.onnx`、`vector_estimator.int8.onnx`、`vocoder.int8.onnx`、`tts.json`、`unicode_indexer.bin`、`voice.bin`。

```bash
ssh <你的服务器>
mkdir -p /opt/jplingo/models/supertonic && cd /opt/jplingo/models
curl -fL --retry 3 -o supertonic.tar.bz2 \
  "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/sherpa-onnx-supertonic-3-tts-int8-2026-05-11.tar.bz2"
echo "82fa96f91c4ef8abaae3a14a3f4153facf88bed821d1f7331cec2700f432c427  supertonic.tar.bz2" | sha256sum -c -
tar -xjf supertonic.tar.bz2
mv sherpa-onnx-supertonic-3-tts-int8-2026-05-11/* /opt/jplingo/models/supertonic/
ls /opt/jplingo/models/supertonic   # 应看到 7 个文件
```

## 4. 阶段三：构建并启动 word-tts

```bash
cd /opt/jplingo/jplingo/self-host     # 按实际仓库路径
cp Caddyfile "Caddyfile.bak.$(date +%Y%m%d-%H%M)"   # 先备份
# compose/服务端已默认 WORD_TTS_SID=9、WORD_TTS_STEPS=6（无需修改）
docker compose up -d --build word-tts
docker compose logs --tail=60 word-tts
docker compose restart caddy
docker compose ps
```

期望日志：

```
[word-tts] 模型已加载 ... sample_rate=44100
[word-tts] listening http://0.0.0.0:8787 ...
```

- `word-tts` 仅容器内暴露 8787，不把端口映射到公网；公网只走 Caddy 443。
- 缓存目录是 Docker 卷 `word-tts-cache`（容器内 `/data/cache`）。
- 新增 `word-tts` 后 Caddy 的 `handle /tts/word*` 会把请求转到该服务；若你另外配置了静态 `/tts/*` 路由，`/tts/word*` 必须更具体并生效。

## 5. 阶段四：服务端验收

在任意能联网的机器：

```bash
# 1) 正常请求：期望 200、Content-Type: audio/wav、CORS: *
curl -sS -D - -o /tmp/word.wav \
  'https://api.jplingo.cn/tts/word?reading=%E3%81%AF%E3%81%97&accent=2&v=1' | head -8
# 播放 /tmp/word.wav 确认是「橋（はし）②」的 F0 调整版

# 2) 第二次应命中缓存（毫秒级）
time curl -sS -o /dev/null 'https://api.jplingo.cn/tts/word?reading=%E3%81%AF%E3%81%97&accent=2&v=1'

# 3) 其它音调型：花 2 / 雨 1 / 学校 0 / おおきい 3 / 新しい 4
curl -sS -o /tmp/hana.wav 'https://api.jplingo.cn/tts/word?reading=%E3%81%AF%E3%81%AA&accent=2&v=1'

# 4) 非法参数应 400；未知路径应 404
curl -sS -o /dev/null -w '%{http_code}\n' 'https://api.jplingo.cn/tts/word?reading=abc&accent=2'
curl -sS -o /dev/null -w '%{http_code}\n' 'https://api.jplingo.cn/tts/word?reading=%E3%81%AF%E3%81%97&accent=9'

# 5) 浏览器跨域预检
curl -sS -o /dev/null -D - -X OPTIONS \
  'https://api.jplingo.cn/tts/word?reading=%E3%81%AF%E3%81%97&accent=2&v=1' | head -8
```

容器侧检查：

```bash
docker compose logs --tail=100 word-tts   # 应看到「合成 ... → <hash>.wav」，二次请求不再出现合成日志
docker stats --no-stream jplingo-word-tts
```

验收项：

- [ ] `/tts/word` 200，`audio/wav`（44.1kHz 单声道），可播放
- [ ] `Access-Control-Allow-Origin: *`、`Cache-Control: public, max-age=31536000, immutable` 存在
- [ ] 同一词二次请求命中缓存（~几毫秒），无重复合成日志
- [ ] 不同音调型（0/1/2/3/4）都能返回正常 WAV
- [ ] 非法 reading / accent 返回 400，不抛 500
- [ ] `docker stats` 内存与 CPU 在预期内，无重启循环

> 第一成词合成在本机实测约 1.3–1.6 秒；VPS 性能不同，以实测为准。服务端合成是串行的，首次并发访问会排队；客户端 3 秒超时会自动回退原发音链。

## 6. 阶段五：打开前端开关并构建新版

1. GitHub → Settings → Secrets and variables → Actions → Variables 新增：

   ```
   NUXT_PUBLIC_WORD_TTS_URL = https://api.jplingo.cn/tts/word
   ```

   （必须是完整端点，含 `/tts/word`。）
2. 网页端（EdgeOne 等）如单独构建，也需要在其构建环境设置同名变量。留空 = 关闭。
3. 更新版本号并发布新版（具体版本号自定，如 `v1.2.61`）：

   ```bash
   # package.json version 先改好（v1.2.60 → 新版本）
   git commit -am "chore: bump version for word pitch TTS"
   git tag v1.2.61
   git push origin main v1.2.61
   ```

   标签触发的 `build-apk` 会注入 `NUXT_PUBLIC_WORD_TTS_URL` 并发布 Release；`main` 推送只产 artifact。
4. 等 `build-apk` 成功，确认 Release 的 `jp-lingo.apk` 已更新。

> 重要：变量是在**构建时**注入的。已经发布/安装的 v1.2.60 不会自动获得第二期；必须出新版并重新安装/更新网页资源。

## 7. 阶段六：端到端验收（网页 + 安卓）

- [ ] 打开 `/jp-words`，点「花（はな）②」「雨（あめ）①」「学校（がっこう）⓪」「食べる（たべる）②」的喇叭：应先走远程高低音音频，并且与 v1.2.60 的原音可区分。
- [ ] 同一词第二次点击明显更快（缓存）。
- [ ] 断网或停掉 word-tts：点词卡应在最多约 3 秒后自动回退原有发音（离线引擎/系统 TTS/浏览器 TTS），不报错、不空白。
- [ ] 未配置变量或音频无音调数据的词：直接走原链，无额外等待。
- [ ] 句子（例句、游戏、学习页）的发音不经过该服务，行为与之前一致。
- [ ] 多音调词只取 `accents[0]` 播放；详情卡仍展示全部读法（与第一期一致）。

## 8. 监控、容量与日常维护

- 合成日志：`docker compose logs -f word-tts`；看是否频繁异常、耗时是否明显上升。
- 缓存体积：`docker run --rm -v jplingo_word-tts-cache:/c alpine du -sh /c`（卷名以实际 compose 项目名前缀为准），或 `docker system df -v`。
- 缓存上限估算：8718 词 × 平均 ~110KB ≈ **1GB 左右**（多音调词只播第一种；缓存按 reading+accent+参数 哈希，理论上最多约 9千 个 WAV）。
- 磁盘/内存告警：服务器已有监控的话加一条；至少每周看一下 `docker compose ps` 和 `docker stats`。
- 算法或参数改动：同步修改 `self-host/word-tts/word_tts_server.py` 的 `ALGO_VERSION` 与 `app/utils/jpWordPitchAudio.ts` 的 `WORD_PITCH_AUDIO_VERSION`，否则旧缓存/旧 URL 仍会被命中；改 `sid`、`steps`、`speed` 会自动进新缓存键。
- 端点公开无鉴权：只接受假名 reading（≤16 拍）和 `0..拍数` 的 accent；如担心被刷，可在 Caddy/前置网关按 IP 限流。

## 9. 回退方案（按影响从小到大）

1. **立即停用音频（无需重新发版）**：在服务器执行 `docker compose stop word-tts`（或临时用 Caddy 把 `/tts/word*` 返回 503）。客户端请求失败后最多等 3 秒自动回退原发音链；服务端上线前建议先演练一次。
2. **关闭前端开关（重新构建后生效）**：把 GitHub 的 `NUXT_PUBLIC_WORD_TTS_URL` 清空（网页端构建环境同步清空）→ 重跑构建/发布；新版不再请求服务端。已安装的旧版 APK 仍保留旧变量，所以需要配合第 1 条或重新安装新版。
3. **回滚服务端配置**：如果 Caddy/compose 改坏，恢复备份 `Caddyfile.bak.*` 和 `docker-compose.yml` → `docker compose restart caddy`；word-tts 容器是新增服务，重建之前不影响原有认证/数据接口。
4. **回滚版本**：重新部署上一个 Release（v1.2.60）或重新打旧 tag/重新构建；旧版 APK 的离线发音仍然可用。

## 10. 上线检查清单（打印/勾选）

- [ ] 第二期代码已从本地提交并推送到包含目标的提交
- [ ] `/opt/jplingo/models/supertonic` 7 个文件齐全，SHA256 校验通过
- [ ] 已确认默认语音为 9 号语者 / 6 步（compose/服务端默认，无需手动设置）
- [ ] `docker compose up -d --build word-tts` 成功，日志模型加载成功
- [ ] `docker compose restart caddy` 后 `/tts/word` 返回 200 + audio/wav + CORS
- [ ] 缓存命中验证通过（第二次请求毫秒级）
- [ ] GitHub/网页构建变量 `NUXT_PUBLIC_WORD_TTS_URL` 已设置
- [ ] 新版构建成功，Release 资产已更新
- [ ] 网页和安卓各抽 4 个词试听通过
- [ ] 停服/断网回退演练通过（≤3 秒回退）
- [ ] 已确认句子/游戏/例句发音不受影响

## 11. 未决/注意事项

- **语音参数**：已默认 sid=9 / steps=6（与试听一致）；如需调整可覆盖环境变量 `WORD_TTS_SID` / `WORD_TTS_STEPS`。
- **本地未提交的其它改动**：输入框 Backspace / 答错后空格跳词的修复目前也在本机未提交，部署第二期时不要误混入第二期提交（除非你决定一起发）。
- **Windows 开发机没有 Docker/Android 工具链**：Docker 构建和 APK 验证由服务器/GitHub Actions 完成；本地方案中的本机实测只覆盖了服务端 Python 逻辑与 HTTP 冒烟（模型加载 1.1s、首个词合成 1.36s、缓存命中 2ms、非法参数 400）。
- 没有数据库、没有迁移、没有新增 Secret；模型包需你自己从官方 Release 下载并核对 SHA。
