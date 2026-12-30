// The page as the device serves it. A project that wants its own parent pages writes its own
// page instead, see web/README.md.

import { mountEditor, WebSocketRuntime } from "./index";

const path = document.querySelector<HTMLMetaElement>('meta[name="bricode-socket"]')?.content;
const address = new URL(path ?? "/ws", location.href);
address.protocol = address.protocol === "https:" ? "wss:" : "ws:";

mountEditor(document.body, { runtime: new WebSocketRuntime(address) });
