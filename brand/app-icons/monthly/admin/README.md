# Administrator monthly icon masters

These opaque 1024×1024 PNG masters use the administrator artwork defined in
`ops/android-apps/scripts/monthly_art.py`.

The 15 themes are `m01`–`m11`, `christmas`, `newyear`, `seollal`, and `chuseok`.
The monthly selector uses Korean dates and the shared holiday calendar in
`shared/app-icons/calendar.json`.

During Pages packaging, `ops/build-admin-monthly-icon.mjs` selects the current
master and creates the 192px and 512px administrator web icons. The SVG preview
uses the same artwork source through `ops/build-monthly-web-icons.py`.
