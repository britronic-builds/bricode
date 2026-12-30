import index from "../../iconsets/base/index.json";
import { inlineIconset, type IconsetIndex } from "./icons";

const files = import.meta.glob<string>("../../iconsets/base/*.svg", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** The base set is part of the code: one file less to fetch per picture from a small device. */
export const baseIconset = inlineIconset(
  "base",
  index as IconsetIndex,
  Object.fromEntries(Object.entries(files).map(([path, svg]) => [path.split("/").pop(), svg])),
);
