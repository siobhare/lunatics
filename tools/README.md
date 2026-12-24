# Озвучка реплик

`voices.py` читает `src/voiceLines.json`, озвучивает каждую фразу и пишет `src/voices.data.json`. Готовый файл уже лежит в репозитории, запускать сценарий нужно только после правки реплик.

Что понадобится:

- `espeak-ng`, `ffmpeg` и Python 3 с пакетами `numpy scipy soundfile onnxruntime pyworld silero-stress`
- рабочая папка, а в ней:
  - `vits-piper-ru_RU-dmitri-medium` и `vits-piper-ru_RU-denis-medium` из [моделей sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models)
  - `esp`: исходники [espeak-ng](https://github.com/espeak-ng/espeak-ng), нужен словарь `dictsource`, куда добавляются ударения

```
python3 tools/voices.py путь/к/рабочей/папке .
```

Высота голоса, размер рта и темп для маленьких, средних и больших лунатиков задаются таблицей `SHAPE`.
