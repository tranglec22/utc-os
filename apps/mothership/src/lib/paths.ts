export function sameDepartment(a: string, b: string): boolean {
  const ra = normalize(a);
  const rb = normalize(b);
  return ra === rb;
}

function normalize(pathname: string): string {
  if (pathname === "/" || pathname === "") return "command";
  if (pathname.startsWith("/settings")) return "settings";
  const m = pathname.match(/^\/rooms\/([^/]+)/);
  return m ? m[1] : pathname;
}
