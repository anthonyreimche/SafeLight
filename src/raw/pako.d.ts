// pako 1 ships no types. Only UTIF calls it (utif-inflate.ts).
declare module "pako" {
  const pako: { inflateRaw(data: Uint8Array): Uint8Array };
  export default pako;
}
