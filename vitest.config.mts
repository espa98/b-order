import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // tsconfig는 jsx를 남겨 두므로(Next가 변환) 테스트에서는 여기서 변환한다
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: { exclude: ["**/node_modules/**", "e2e/**", ".next/**"] },
});
