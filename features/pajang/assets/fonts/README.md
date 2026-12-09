# Pajang wordmark

`pajang-wordmark.woff2` is a local subset of **Single Day**, designed by DXKorea Inc.
It contains `파장오쭈다` and a space for the entrance title and the Pajang masthead.
Body text keeps its existing font.

- Copyright 2015 DXKorea Inc. All rights reserved.
- License: SIL Open Font License 1.1; the full notice is in `Single-Day-OFL.txt`.
- Upstream: https://github.com/google/fonts/tree/main/ofl/singleday
- Source in this repository: `park/assets/fonts/single-day.woff2`.
- Source SHA-256: `677b28b0206de81c3b010a51a8d760a0847107f671da075f8222b1ca69a79f79`.
- Subset: 2,564 bytes; SHA-256 `1b7eec31c34db8848d98cca5d22b5b5f8bcd557f622032c8d7076714f44abf3c`.

To regenerate from the repository root with fontTools and Brotli installed:

```sh
pyftsubset park/assets/fonts/single-day.woff2 --text='파장오쭈다 ' --flavor=woff2 --name-IDs='*' --name-languages='*' --output-file=features/pajang/assets/fonts/pajang-wordmark.woff2
```

Both Pajang entry documents preload the same local font used by `shell.css`.
No font service request is needed to draw the brand.
