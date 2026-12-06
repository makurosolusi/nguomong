// Bun resolves `import x from "<wasm file>" with { type: "file" }` to the (embedded) file path.
declare module "*.wasm" {
  const path: string;
  export default path;
}
declare module "wasm-media-encoders/wasm/mp3" {
  const path: string;
  export default path;
}
