# Tests

The tests start the real app on a virtual display. They move a real mouse and use a real keyboard. Do not add unit tests or mocks: they do not show that the app operates for a user.

## Run

```bash
npm run test:ci                    # essential tests
npm test                           # all tests
npm run build && node --test test/git.test.js   # one file
E2E_PACKAGED=1 npm test            # tests build/NodeRedDesktop-linux-x64, not the source
npm run coverage                   # all tests, then the lines that did not run
```

The tests do not use your screen or your data. Screenshots are in `build/e2e/shots`.

## Prepare the PC

1. Use Linux. Install `xvfb`, `xdotool`, `imagemagick`, `dbus`, Git and `python3-gi`.
2. Run `npm install` and `npx install-electron`.
3. Give the Chromium sandbox its permissions. Do this again after each update of Electron:

```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

Do not use `--no-sandbox` to go around step 3.

## Write a test

- `test/app.js` has the functions: `App.create(t)`, `start()`, `attach(address)`, `find(selector, text)`, `click(selector, text)` and `screenshot(name)`.
- Each test has its own copy of the app, display and data folder. The test removes them at the end.
- Use `until()` to wait for a result. A fixed wait makes a test slow and unreliable.
- Start the name with `CI: ` only if the test is essential: start, save, security or data loss. GitHub runs these tests for each pull request, push to `main` and release.
