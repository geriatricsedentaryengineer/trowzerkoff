# Trowzerkoff

A browser orchestra with 470 clips, 109 source recordings and exactly one kind of instrument. Drop in a WAV or MIDI, or start with Beethoven and Mozart. Watch the piano roll, audition the bubbling layer, then export a performance made entirely from recorded farts.

**Try this first.** Play the 30-second Mozart demo on Balanced. Switch to Big band, click Render track and listen again. You’ll hear what the extra 194 notes do to the melody. Reset restores Balanced, wet preference **1.10**, tempo **100%** and mastering **off**. Render again to hear the reset.

## Run Trowzerkoff

[Open the player](https://geriatricsedentaryengineer.github.io/trowzerkoff/) · [Repository](https://github.com/geriatricsedentaryengineer/trowzerkoff) · [Local Python instructions](LOCAL.md)

This repository contains two ways to run the same instrument. GitHub Pages serves the browser player. The local Python app provides a separate server and uses PyTorch for WAV transcription.

| Location | Purpose |
| --- | --- |
| `index.html` | For root deployments, forwards the visitor to `./docs/`. |
| `docs/index.html`, `docs/app.js`, `docs/worker.js` | Standalone browser player and Web Worker |
| `docs/assets/` | Browser bank in PCM and JSON, demo MIDI files, Lite model and V10 head |
| `starter.py`, `start.py` | Equivalent local launchers. Use `python starter.py` with Python 3.11 or 3.12. |
| `app.py`, `engine.py`, `detector.py`, `midi.py` | Local HTTP server, renderer, transcriber and MIDI reader |
| `bank/`, `models/` | Local NumPy bank, metadata, tuning and trained projection |
| `examples/` | Local WAV previews, MIDI scores, credits and validation results |
| `web/` | Local interface that connects to app.py. Launch through the Python server. |
| `experiments/`, `tests/` | Kaggle notebook, results, conversion utilities and checks |

## Publish on GitHub Pages

1. For an existing checkout, merge the archive contents into the repository root. Keep your existing LICENSE and review changes before committing. Avoid nesting the project in another folder. Check redistribution terms for the [recordings](docs/credits.html) before uploading bank files.
2. Open [Settings → Pages](https://github.com/geriatricsedentaryengineer/trowzerkoff/settings/pages). Select **Deploy from a branch**, **main**, **/docs** and **Save**. This publishes only the browser folder. The public URL ends with `/trowzerkoff/`.
3. Wait for **pages build and deployment** in [Actions](https://github.com/geriatricsedentaryengineer/trowzerkoff/actions) to succeed. Open **Visit site**. Für Elise should show 139 notes and Mozart 272 on Balanced.

If the root gives a 404 while [the nested player](https://geriatricsedentaryengineer.github.io/trowzerkoff/docs/) plays, Pages is serving the repository root. Switching to **/docs** is sufficient with the existing site files. Alternatively keep **/(root)** and add the supplied root index.html alongside README.md. It redirects visitors to the nested player. Preserve the actual player in docs/index.html. When publishing **/docs**, use the shorter URL without the extra docs segment.

[Publishing source documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

No build step, Python service, GPU, API key or GitHub secret is needed to serve the site. All local URLs are relative. Keep the assets under `docs/assets/`. GitHub Pages serves the files, and each visitor’s device does the work.

For a local preview run `python -m http.server 8000 --directory docs` from the repo root and open [localhost](http://localhost:8000/). Opening index.html directly can block workers and asset requests.

## Choose an input

| Input | Where notes come from | Download and tradeoff |
| --- | --- | --- |
| Demo | Saved V10 Dettato MIDI from two classical performances | Plays with the bundled bank. No new transcription. |
| MIDI | Format 0 or 1 with ticks per quarter note, tempo changes and channel 10 drums | Best control over the score. Pitched parts share the same sample bank. |
| WAV · Dettato | Browser ONNX transcriber with the selected V10 projection | About 82 MB plus ONNX Runtime on first use. Start with 10–30 seconds on desktop. |
| WAV · Lite | Small bundled harmonic classifier | Works without external model hosts. Best for clear melodies, can miss dense chords. |

Select the WAV engine after choosing a file. If the model host, memory or WebAssembly support blocks Dettato, select **Lite** and render again. The app reports the failure and leaves the choice to you. WAV and MIDI are limited to 160 MiB, ten minutes of input and 30,000 notes. Large files can exhaust a mobile tab before those limits.

The app reads your file into browser memory. It makes no song upload request. Dettato fetches runtime code from jsDelivr and weights from Hugging Face, which receive ordinary network requests. Demos, MIDI and Lite use only this site's files. No service worker is installed. Reloading the site still requires access to the host.

## Architecture

```mermaid
flowchart TD
    UI["Player and mix desk · app.js"] --> W["Web Worker · worker.js"]
    W --> M["MIDI parser or saved demo score"]
    W --> D["16 kHz WAV · Dettato ONNX + V10 head"]
    W --> L["12 kHz WAV · Lite pitch classifier"]
    M --> N["Notes · start, pitch, duration, strength, part"]
    D --> N
    L --> N
    N --> A["Filtering, chord ranking and voice allocation"]
    A --> S["Pitch, trim, fade and mix · engine.js"]
    B["470 real clips · bank.pcm + bank.json"] --> S
    S --> X["Dry or mastered WAV"]
    A --> Y["Arranged MIDI"]
    S --> Z["JSON session and sample provenance"]
```

The model estimates **which notes to play**. Only the sample bank supplies sound. Neither the input waveform nor a synthesized backing track enters the mixer. The worker caches the current transcription so editing the mix does not rerun the network.

### From audio to notes

- **Dettato** uses [the third-party ONNX export](https://huggingface.co/fpp-ableton/dettato-onnx) of [KobiMusic’s transcriber](https://huggingface.co/kobimusic/dettato). [dettato.js](docs/dettato.js) runs 8-second windows with a 4-second hop on single-threaded WebAssembly. It requests the hidden tensor of shape 1 × 368 × 400 × 88, applies the bundled six-channel projection and sigmoid, and blends overlapping probabilities with Hann weights.
- Each of the 88 piano keys has two onset, activity and release lanes. The decoder tests onset peaks at 0.25 and 0.30, activity at 0.40 and release at 0.30 on a 20 ms grid. Close competing peaks are suppressed. This is a browser implementation of decoding. Its timing and output can differ from the Python run.
- **Lite** uses a 4,096-point FFT, 25 ms hops and a shared 66 → 48 → 1 network across MIDI pitches 36–91. The training examples used synthetic harmonic mixtures. This is a separate model from Dettato.
- **Scope** includes pitched vocal and instrument lines when detected. A mixed WAV loses lyrics and source identities. The separate Dettato drum, evidence and instrument-grouping networks are absent. For explicit drum hits use channel 10 MIDI. Drum pads also use real recordings.

### From notes to sound

1. Reject weak and short pitched events. Merge same-key repeats and group nearby attacks. Balanced uses a 0.12 strength floor, 56 ms minimum duration, 125 ms repeat guard and 32 ms chord window.
2. Rank by strength, duration, top note, bass and continuity. Optionally reduce octave doubles. Shorten quieter active notes when new notes need their voices. The cap covers score notes, including drums. The optional texture accent is separate.
3. Fold extreme pitches by octaves into MIDI 36–91 for playback. Rank candidate clips by wetness, tonal concentration, required pitch shift and usable length. Seeded selection varies the choice among up to four close alternatives. The bank includes a tuning fallback.
4. Resample, trim and fade each clip. Pitched gates normally span 48–255 ms and can end earlier when voices are stolen. There are no sustain loops, reverb or delay. One short bubbling accent can follow the lead of each chord.
5. Export 24 kHz, 16-bit mono PCM. Dry normalizes the sample peak to about −1.06 dBFS. Optional mastering adds high-pass filtering, low-mid cleanup, body and presence EQ, compression and look-ahead peak limiting. The ceiling controls sample peaks. No integrated loudness or true-peak target is implied.

**Wet preference** biases sample selection and accent gain. It uses short-term amplitude changes, burst peaks and spectral energy as proxies. It has no human wetness labels. Set **Bubbling layer** to zero to isolate pitched clips. Audition a pad to lock the texture to one recording. **Auto** releases the lock. **Shuffle** changes the seed and raises variety to at least 50%. Dry/Master switches the playback and WAV download. MIDI contains the arranged score. JSON records settings and every sample event, including file, bank row, start frame, playback rate, length, gain and layer.

## Training and evaluation

The archived [V10 Kaggle notebook](experiments/Trowzerkoff_v10_Dettato.ipynb) builds the bank and adapts Dettato. Training is optional for Pages. Attach [Alec LeDoux’s recordings](https://www.kaggle.com/datasets/alecledoux/fart-recordings-dataset) and [MusicNet](https://www.kaggle.com/datasets/imsparsh/musicnet-dataset), enable Internet and two T4s, then run all cells. No previous Studio archive is required.

**Bank construction.** The recorded run used seed 508 and a candidate pool limit of 1,152. It produced 470 rows of up to 9,600 samples from 109 recordings. [Build metadata](experiments/build.json) includes the source NumPy bank digest. With NumPy installed, run `python experiments/export_bank.py PATH_TO_BANK_DIRECTORY` on a directory containing bank.npy, instruments.json and tuning.json. The exporter strips padding, quantizes the PCM and calculates ranking features and eight audition pads. It overwrites both browser bank files. To use a new compatible projection, replace `docs/assets/dettato_selected.safetensors`. Replace the two tuned MIDI files separately to refresh the demos.

**Training design.** The [split](experiments/split.json) contains ten piano and ten ensemble recordings. Each family contributed eight train and two validation recordings. Up to 80 seconds per recording were divided into 8-second windows. Excerpts with fewer than four annotated attacks were skipped. The two T4s evaluated opposite perturbations of the projection on the same mini-batch, two clips per family. Eight rounds of eight paired updates used initial radius 0.055 and learning rate 0.025. The backbone stayed frozen. This was supervised, gradient-free calibration of a six-output head. The recording bank required no captions.

**Scoring.** Ignore starts within 150 ms of excerpt edges. Match each reference to the closest unused prediction of identical pitch within ±50 ms. Onset F1 is `2 × matches / (reference count + prediction count)`. Joint onset-and-offset F1 additionally requires release error within the larger of 50 ms and 20% of reference duration. Average per excerpt within each family. The selection score is `0.35 × (piano onset + ensemble onset) + 0.15 × (piano joint + ensemble joint)`. The update objective adds a small confidence term. Checkpoint selection uses the plain score.

### MusicNet validation results

| Metric | Frozen | Round 5, selected | Round 8 |
| --- | ---: | ---: | ---: |
| Piano onset F1 | 61.34% | 61.53% | 61.54% |
| Piano joint F1 | 18.57% | 20.30% | 19.87% |
| Ensemble onset F1 | 55.87% | 55.86% | 55.85% |
| Ensemble joint F1 | 41.29% | 41.87% | 41.74% |
| Weighted score | 50.00% | **50.41%** | 50.33% |

[Full validation history](experiments/validation.json) shows a modest **+0.41 percentage point** gain. Piano release timing improved most. Ensemble onset F1 slipped slightly. The same four validation recordings were used to choose the checkpoint, so these figures cannot establish generalization to pop, singing or drums. They measure the Python transcription run before the browser arranger. No browser transcription benchmark or controlled listener study has been completed.

### What worked and what didn’t

| Experiment | Observation | Decision |
| --- | --- | --- |
| V6 Basic Pitch adaptation | [Selection score](experiments/v6_history.csv) rose from 0.5663 to 0.5670 at epoch 1 and fell to 0.5565 by epoch 5. The metric used frame F1 and differs from V10. | Select checkpoints on validation. Avoid comparing the two scores directly. |
| V7.1 MuScriptor | Required gated model access. Long sustained repetitions sounded echo-like in listening feedback. | Use public Dettato and trimmed one-shots. |
| V7.2 vs V7.3 | Full clips preserved more texture but overlapped fast notes. The listener preferred the trimmed version. | Keep short gates and offer independent texture control. |
| V10 frozen vs tuned | Für Elise stayed at 145 detected and 144 arranged notes. Mozart changed from 655 to 643 detected and 464 to 466 arranged. | Keep round 5. Note counts alone cannot prove improved accuracy. |
| Browser presets | Balanced reduces rapid repeated keys on Mozart but also drops inner voices. | Offer Solo, Balanced and Big band instead of forcing one density. |

The historical [V10 report](experiments/report.json) used wet 1.4 and post-processing on. Its **arranged** MIDI files are the browser demo **inputs**. The browser applies a second, user-controlled arrangement pass. Current defaults are wet 1.1, tempo 100% and post-processing off.

### Browser renderer regression results

Measured with the shipped worker under Node on 30-second demos. The last two columns count simultaneous score samples and consecutive same-key attacks less than 100 ms apart. Texture accents are excluded. Both demos peaked at −1.06 dBFS in all three presets due to dry normalization.

| Demo | Preset | In | Out | Max simultaneous | Rapid repeats |
| --- | --- | ---: | ---: | ---: | ---: |
| Für Elise | Solo | 144 | 131 | 1 | 0 |
| Für Elise | Balanced | 144 | 139 | 3 | 0 |
| Für Elise | Big band | 144 | 144 | 3 | 0 |
| Eine kleine Nachtmusik | Solo | 466 | 144 | 1 | 0 |
| Eine kleine Nachtmusik | Balanced | 466 | 272 | 3 | 0 |
| Eine kleine Nachtmusik | Big band | 466 | 466 | 7 | 18 |

Rapid repeats can be musically intentional. To evaluate perception, compare the same excerpt and seed at matched loudness, randomize playback order, then rate melody recognition, rhythm, texture and unwanted echoes separately. Include a vocal mix and a drum-heavy track before drawing broader conclusions.

## Tests and maintenance

Run from the repository root with Node 22 or newer.

```sh
node tests/reset.cjs
node tests/check.cjs
npm install --no-save --no-package-lock playwright@1.56.1
npx playwright install chromium
node tests/browser.cjs
```

The first two checks need no packages. They exercise slider reset, [six render fixtures](experiments/browser.json), repeatability, polyphony, sample attribution, MIDI reimport, a pinned texture, a mastering ceiling, Lite on A4 and a synthetic Dettato decoder input. Use `node tests/check.cjs --record` only to deliberately replace reviewed expectations.

[GitHub Actions](.github/workflows/tests.yml) runs the checks and Chromium under the project subpath. Choose **Run workflow** manually to include the external Dettato download and inference smoke test. A pure tone can produce no notes, so that test checks graph execution only. The ONNX URL tracks the exporter's main branch. A changed graph, blocked CDN or incompatible runtime can break that path. Verify with a real WAV after deployment.

## Credits and reuse

See [site credits](docs/credits.html) and [recording references with hashes](experiments/credits.json). Beethoven’s Für Elise was performed by [Gaodifan](https://commons.wikimedia.org/wiki/File:FurElise.ogg), public domain. Mozart’s [Eine kleine Nachtmusik, I. Allegro](https://commons.wikimedia.org/wiki/File:Mozart_-_Eine_kleine_Nachtmusik_-_1._Allegro.ogg) was performed by the Advent Chamber Orchestra, Al Goldstein collection. The Mozart MIDI transcription and rearrangement are shared under [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/). Preserve attribution and share-alike terms for adaptations. The original performance audio is omitted.

Dettato by Nathan Mills / KobiMusic, with a modified projection, and the fpp-ableton ONNX conversion use [Apache 2.0](docs/assets/Apache-2.0.txt). [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) provides inference. Review the linked dataset terms separately before redistributing the bank. The source recordings were made in varied environments and may contain incidental background noise.
