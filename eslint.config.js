import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["spike/", "node_modules/", "dist/", "out/", "data/"] },
  ...tseslint.configs.recommended,
  { rules: { "@typescript-eslint/no-explicit-any": "error" } },
);
