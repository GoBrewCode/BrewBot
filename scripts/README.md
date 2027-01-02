# scripts

Only these folders, this file and `install-server.sh` sit at the top level. `bun run check:scripts-layout` fails on any other file here.

Do not move `install-server.sh`. Released apps, the website and the docs download it from this path on `main`.

- `dev/`: run the app and its dev services, prepare, seed and reset dev data, dev tools.
- `build/`: package, sign and release the app, install and pin runtimes, build mobile and CI runner images.
- `checks/`: static checks, lint helpers, i18n, migration freezes, type checks, and tests of these scripts.
- `bench/`: timing and token-use measurements.
- `e2e/`: end-to-end tests, grouped by feature (`providers/`, `agents/`, `browser/`, `channels/`, `mobile/`, and so on).
- `fixtures/`: shared test helpers and data used by more than one group.
- `hosting/`: hosted server, pool operator, cloud setup and deploy scripts.
