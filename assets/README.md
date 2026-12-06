# assets

Release metadata for the Supertonic 3 voice model, which the app downloads at startup (SPEC §2).

- `manifest.supertonic3-v1.json`: every model and voice file with its path, flat release name, sha256 and size. It holds no URLs; the base URL is config.
- `LICENSE`: OpenRAIL-M license text, copied byte-for-byte from `Supertone/supertonic-3`.
- `USE_RESTRICTIONS.md`: Attachment A use restrictions, which must be passed on to users of any service built on the model.

## Source

Model: Supertone Supertonic 3 (`Supertone/supertonic-3` on Hugging Face). Upstream was archived on 2026-09-09.

## Regenerate the manifest

```sh
bun scripts/assets-stage.ts [sourceDir] [--out stagingDir]
```

`sourceDir` defaults to `$HOME/.wibu/tts/model`; `--out` defaults to a temp dir. The script hashes each file, copies it to the staging dir under its flat release name, writes `assets/manifest.supertonic3-v1.json`, and copies `LICENSE` and `USE_RESTRICTIONS.md` to staging. Upload the staging dir to the GitHub Release `assets-supertonic3-v1`.

## Never commit model files

The model is about 383 MB. GitHub rejects files over 100 MB and Git LFS has a 1 GB/month quota. Model files go to the release only, never to git or LFS.
