// Start page for development: choose an example manifest, try the editor without a device.
// Not part of the built package.

import type { Manifest } from "../core";
import { inlineIconset, mountEditor, type IconsetIndex, type ParentPage } from "../index";
import { FakeRuntime } from "../runtime";
import { h } from "../ui/dom";

const manifests = import.meta.glob<Manifest>("../../../spec/examples/manifests/*.json", {
  import: "default",
  eager: true,
});
const byName = new Map(
  Object.entries(manifests).map(([path, manifest]) => [
    path.split("/").pop()?.replace(".json", "") ?? path,
    manifest,
  ]),
);

const indexes = import.meta.glob<IconsetIndex>("../../iconsets/*/index.json", {
  import: "default",
});
const pictures = import.meta.glob<string>("../../iconsets/*/*.svg", {
  query: "?raw",
  import: "default",
});

/** Loads a set from iconsets/ the way a build tool sees it. */
async function loadIconset(name: string) {
  const directory = `../../iconsets/${name}/`;
  const index = await indexes[`${directory}index.json`]?.();
  if (!index) return undefined;
  const files: Record<string, string> = {};
  for (const [path, load] of Object.entries(pictures)) {
    if (path.startsWith(directory)) files[path.slice(directory.length)] = await load();
  }
  return inlineIconset(name, index, files);
}

/** Shows where a project can add its own pages. */
const examplePage: ParentPage = {
  id: "example",
  title: { de: "Beispielseite", en: "Example page" },
  open(container, { runtime }) {
    container.append(h("p", {}, runtime.manifest?.project.id ?? ""));
  },
};

const chosen = new URLSearchParams(location.search).get("manifest");
const manifest = byName.get(chosen ?? "");
if (manifest) {
  const runtime = new FakeRuntime(manifest);
  // For the browser's console and for the tests: send sensor values, see what was sent.
  Object.assign(window, { runtime });
  mountEditor(document.body, { runtime, loadIconset, parentPages: [examplePage] });
} else {
  const links = [...byName].map(([name, { project }]) =>
    h("li", {}, h("a", { href: `?manifest=${name}` }, project.name ?? name)),
  );
  document.body.append(h("h1", {}, "bricode"), h("ul", {}, ...links));
}
