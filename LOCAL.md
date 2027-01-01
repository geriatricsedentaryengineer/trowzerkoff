# Trowzerkoff · Fart Orchestra 11

The app starts with post-processing off, tempo at 100% and wet sample preference at 1.1. Reset restores these settings.

## Quick start
Extract the entire folder to a writable location. Use Python 3.11 or 3.12 with pip and venv, a modern web browser and Internet for installation. No Kaggle account, older ZIP, separate dataset or Hugging Face token is needed.

- **Windows** — double-click Start-Windows.bat or run `py -3 start.py`.
- **macOS and Linux** — open a terminal inside this folder and run `python3 start.py`.

The launcher creates .venv and installs NumPy and SciPy on first use. If a browser doesn't open, use the local address in the terminal. Keep the terminal open until you're finished. Ctrl+C stops the server. Don't open web/index.html directly.

Start with the two built-in demos or play the WAVs in examples/ without launching the app. These arrangements come from the supplied V10 Dettato tuned MIDI files. They were already reduced to V10's clear arrangement, so some voices a new transcription might detect are absent.

## Your files
Drop a standard MIDI file or PCM WAV on the source area. Click **Render track**. Select the waveform or piano roll and click to seek. Space plays or pauses when the page has focus. Click the green conductor to audition a sound. These previews do not enter the export.

MIDI and the demos run with the lightweight dependencies alone. On the first WAV render, the launcher environment additionally installs dettato 2.0.1 and its Python dependencies, including PyTorch. It retrieves config.json and model.safetensors from the public kobimusic/dettato repository and checks the model hash against the V10 training run. This requires Internet and may use several GB for dependencies. The model is cached locally. To do this in advance or troubleshoot, stop the server, run `python3 start.py --model` (Windows `py -3 start.py --model`), then restart. Use the normal launcher for future sessions. The app uses CUDA when PyTorch detects it, otherwise CPU. CPU transcription can be slow. The most recent WAV transcription is reused when you adjust the mix.

The included models/dettato_selected.safetensors is your V10 validation winner, epoch 5. It contains head.weight and head.bias. The public base is downloaded separately at first WAV use. No audio is uploaded. Rendered files are temporary. Download anything you want to keep before closing or after rendering. The server retains four recent renders and binds only to localhost.

## Playing with the controls
- **Solo / Balanced / Big band** change the five main note controls and octave reduction. The separate timing, sound and master settings stay put. Reset restores all settings. Click Render track after edits.
- **Max voices** limits simultaneous rendered note clips, including MIDI drums. The optional texture accent is an additional layer attached to a chord. The filter groups attacks within the chord window, merges identical pitches within the repeat guard and ranks notes by strength, length, register and melodic continuity. New notes can shorten older quieter notes. Disable octave reduction to keep octave doublings.
- **Min. strength** uses Dettato confidence on imported WAVs and velocity on MIDI and demos. Shorter repeat guards and lower minimum lengths preserve fast runs. Too many missing notes? Lower both filters.
- **Farts** favors clips with fluctuating energy and low/mid-frequency noise. Wetness is estimated. It isn't a human label. The bubbling layer adds a short recorded accent at chord onset. Tap any of the eight pads to hear it and pin it for the accent, or choose Auto. Turn up variety and shuffle to try alternate pitched recordings. Set a nonzero wetness and layer gain to hear the pinned accent. Trim length controls pitched clips from 48 to 255 ms before voice stealing. No sustain loops.
- **Master** applies a 35 Hz high pass, 145 Hz body EQ, gentle 390 Hz cut, 2.6 kHz presence EQ, soft-knee dynamics and sample-peak limiting. Dry bypasses that chain with peak normalization. The Dry/Master buttons switch immediately after a processed render. The displayed peak describes the rendered output. No reverb or synthetic accompaniment.
- **WAV** downloads the selected A/B mix in mono 24 kHz PCM 16-bit. **MIDI** saves the filtered score, not the recording sounds. **JSON** saves the settings, score and sample-by-sample playback log.
- Limits are 10 minutes, 160 MB and 30,000 notes per source. Standard MIDI formats 0/1 with PPQ timing work. Pedal and pitch bend are ignored. Channel 10 controls percussion. WAV uses the tuned pitched-note transcriber only. It follows pitches in mixtures including singing, without reconstructing lyrics or separately detecting a drum track. The original song never enters the output mixer. Ambient sounds in the recorded clips may remain.

## Files and verification
- app.py serves the UI and render API. web/ contains HTML, CSS, JS and the original conductor SVG.
- detector.py loads the public base and your V10 projection parameters. midi.py handles MIDI parsing. engine.py filters, mixes, masters and exports.
- bank/ contains the verified V10 470-clip bank, tuning, original clip hashes and build metadata.
- Optional test from the folder after setup: `.venv/bin/python test_local.py` or `.venv\Scripts\python.exe test_local.py` on Windows. Add `--wav` to exercise real Dettato inference as well.

## Credits
The sample bank comes from the supplied Orchestra_10.zip and Alec LeDoux's recordings at https://www.kaggle.com/datasets/alecledoux/fart-recordings-dataset. Review dataset permissions before sharing. Dettato by KobiMusic (Apache 2.0) is at https://huggingface.co/kobimusic/dettato and https://github.com/kobimusic/dettato. The adapter contains modified projection weights from the supplied training run. Use music you have permission to transcribe.

See examples/credits.json for recording links and hashes. Für Elise is based on Gaodifan’s performance. The Mozart example adapts the Advent Chamber Orchestra performance from the Al Goldstein collection with new note filtering and recorded samples, under CC BY-SA 2.0 https://creativecommons.org/licenses/by-sa/2.0/.
