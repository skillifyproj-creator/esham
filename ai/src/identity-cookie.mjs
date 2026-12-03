// Only the server-owned identity cookie is forwarded to the backend; other cookies never leave the gateway.
export function identityCookie(header='') {
  return header.split(';').map(x=>x.trim()).filter(x=>/^Esham\.Identity(?:C\d+)?=/.test(x)).join('; ');
}
