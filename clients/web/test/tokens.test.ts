import { readFileSync } from "node:fs";
import path from "node:path";

const tokens = JSON.parse(readFileSync(path.resolve(__dirname, "../../../design/tokens.json"), "utf8"));
const css = readFileSync(path.resolve(__dirname, "../src/styles/tokens.css"), "utf8");
const [lightBlock, darkBlock] = css.split("@media (prefers-color-scheme: dark)");

const cssVar = (name: string) => `--${name.replace("/", "-")}`;

describe("design tokens stay in sync with Figma export", () => {
  it.each(Object.entries(tokens.color.light as Record<string, string>))("light %s", (name, hex) => {
    expect(lightBlock).toContain(`${cssVar(name)}: ${hex};`);
  });
  it.each(Object.entries(tokens.color.dark as Record<string, string>))("dark %s", (name, hex) => {
    expect(darkBlock).toContain(`${cssVar(name)}: ${hex};`);
  });
  it("radius scale", () => {
    for (const [k, v] of Object.entries(tokens.radius as Record<string, number>)) expect(css).toContain(`--radius-${k}: ${v}px;`);
  });
});
