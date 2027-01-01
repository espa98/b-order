import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// 접두어 없는 border-input은 입력창(input·select·textarea)만 쓰는 테두리 색이다 (버튼의 dark:border-input은 제외)
const inputStyleFiles = ["app", "components"].flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".tsx") && !name.endsWith(".test.tsx"))
    .map((name) => join(root, name))
    .filter((path) => /(?<![:\w-])border-input/.test(readFileSync(path, "utf8"))),
);

test("입력창은 클릭해도 테두리가 1px이다: 덧붙는 ring 없이 테두리 색만 바뀐다", () => {
  expect(inputStyleFiles.length).toBeGreaterThan(0);
  for (const path of inputStyleFiles) {
    const source = readFileSync(path, "utf8");
    expect(source, path).not.toMatch(/focus-visible:ring-\d/);
    expect(source, path).toContain("focus-visible:border-ring");
  }
});
