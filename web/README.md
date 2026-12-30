# Editor

TypeScript and Vite, no framework. So far: level 0 (trying things out),
level 1 (picture chain), level 2 (when-then) and the parent area.

| Command                         | What it does                                                     |
| ------------------------------- | ---------------------------------------------------------------- |
| `npm run dev`                   | development page: choose an example manifest, no device needed   |
| `npm test`                      | unit tests: contracts in `spec/`, runtimes, icon sets            |
| `npm run test:e2e`              | browser tests (`npx playwright install chromium` once)           |
| `npm run build`, `npm run size` | package in `dist/`, its gzip size                                |
| `npm run generate`              | types and validators from `spec/`, after a change of the schemas |

On the development page `runtime` in the browser's console is the fake device:
`runtime.emulate({ t: "state", dev: "sensor1", key: "color", value: "red" })`.

## Using it in a project

Serve `dist/` from the device. `index.html` connects to the WebSocket at `/ws` of the same
host and connects again by itself; change the `bricode-socket` entry in its head for another path. The project's icon set
belongs into `iconsets/<name>/` next to it, see [iconsets/README.md](iconsets/README.md).
The build puts `example-train` there; delete it if the project does not use it.

For own pages in the parent area, write your own page instead of `index.html`:

```html
<link rel="stylesheet" href="./bricode.css" />
<script type="module">
  import { mountEditor, WebSocketRuntime } from "./bricode.js";

  mountEditor(document.body, {
    runtime: new WebSocketRuntime(`ws://${location.host}/ws`),
    parentPages: [
      {
        id: "pair",
        title: { de: "Koppeln", en: "Pair" },
        open(container, { runtime, lang }) {
          // Fill the container; messages with runtime.request({ t: "x.<project>.pair" })
          return () => {}; // called when the page is left
        },
      },
    ],
  });
</script>
```

## On the home screen

`index.html` names `app.json` (a web app manifest) and `app-icon.png`, so a tablet can put the
page on its home screen with a name and a picture. Replace both files to use your own; keep
`?app` in `start_url`. The picture is square without transparent parts, and what matters is
in the middle 80 %, because launchers cut off the corners. `app-icon.svg` is its source.

A small device in the home network has no HTTPS. That is enough for an iPad, which opens the
page without any bar. Android Chrome only makes a shortcut and keeps a bar with the address;
the editor therefore switches to full screen with the first tap. There is no offline copy:
a service worker needs HTTPS, and without the device there is nothing to control.

Your own page needs the same `link` and `meta` elements in its head.

## Pictures

![Railway](../docs/images/level0/train.png)

![Picture chain](../docs/images/level1/running.png)

![When-then](../docs/images/level2/rows.png)
