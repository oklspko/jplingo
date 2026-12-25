FROM python:3.12-slim-bookworm

# pyworld 需要在本机编译（Linux wheel 不保证存在）
RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential python3-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY word_tts_server.py ./

ENV WORD_TTS_HOST=0.0.0.0 \
    WORD_TTS_PORT=8787 \
    WORD_TTS_SID=9 \
    WORD_TTS_STEPS=6 \
    TTS_MODEL_DIR=/models/supertonic \
    WORD_TTS_CACHE_DIR=/data/cache

EXPOSE 8787
CMD ["python", "word_tts_server.py"]
