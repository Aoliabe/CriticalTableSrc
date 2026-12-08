// safeFetch.ts — fetching addresses people typed, without letting them reach into our own network.
import dns from "dns/promises";
import net from "net";

function isPrivate(ip: string): boolean {
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === "::1" || l === "::") return true;
    if (l.startsWith("::ffff:")) { const v4 = l.slice(7); return net.isIPv4(v4) ? isPrivate(v4) : true; }
    return /^f[cd]/.test(l) || /^fe[89ab]/.test(l);
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

async function assertPublicUrl(raw: string): Promise<URL> {
  const url = new URL(raw);                                  // throws on garbage
  if (url.protocol !== "https:") throw new Error("Only https links are allowed");
  const addrs = await dns.lookup(url.hostname, { all: true });
  if (!addrs.length || addrs.some(a => isPrivate(a.address))) throw new Error("Blocked address");
  return url;
}

/** fetch() for user-supplied links: https only, no private addresses, redirects re-checked. */
export async function safeFetch(raw: string): Promise<Response> {
  let url = await assertPublicUrl(raw);
  for (let i = 0; i < 3; i++) {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      url = await assertPublicUrl(new URL(loc, url).toString());
      continue;
    }
    return res;
  }
  throw new Error("Too many redirects");
}
