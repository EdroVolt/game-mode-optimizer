export function encodePs(script: string): string {
  return Buffer.from(script.trim(), 'utf16le').toString('base64');
}

export function escapePsSingle(val: string): string {
  return val.replace(/'/g, "''");
}
