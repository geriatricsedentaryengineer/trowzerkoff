# Trowzerkoff

A fart audio-conditioned model which converts any song into its fart rendition.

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


## Credits and reuse

See [site credits](docs/credits.html) and [recording references with hashes](experiments/credits.json). Beethoven’s Für Elise was performed by [Gaodifan](https://commons.wikimedia.org/wiki/File:FurElise.ogg), public domain. Mozart’s [Eine kleine Nachtmusik, I. Allegro](https://commons.wikimedia.org/wiki/File:Mozart_-_Eine_kleine_Nachtmusik_-_1._Allegro.ogg) was performed by the Advent Chamber Orchestra, Al Goldstein collection. The Mozart MIDI transcription and rearrangement are shared under [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/). Preserve attribution and share-alike terms for adaptations. The original performance audio is omitted.

Dettato by Nathan Mills / KobiMusic, with a modified projection, and the fpp-ableton ONNX conversion use [Apache 2.0](docs/assets/Apache-2.0.txt). [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) provides inference. Review the linked dataset terms separately before redistributing the bank. The source recordings were made in varied environments and may contain incidental background noise.
