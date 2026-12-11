import dns from "node:dns/promises";
import net from "node:net";
import * as cheerio from "cheerio";
import robotsParser from "robots-parser";

const USER_AGENT = "MohengResearchBot/1.0";
const MAX_BYTES = 1_500_000;

function privateIp(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^::ffff:/, "");
  if (net.isIPv4(normalized)) {
    const p = normalized.split(".").map(Number);
    return p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224 ||
      (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
      (p[0] === 169 && p[1] === 254) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && p[1] === 168) ||
      (p[0] === 192 && p[1] === 0 && p[2] === 0) ||
      (p[0] === 192 && p[1] === 0 && p[2] === 2) ||
      (p[0] === 198 && (p[1] === 18 || p[1] === 19 || p[1] === 51)) ||
      (p[0] === 203 && p[1] === 0 && p[2] === 113);
  }
  return normalized === "::1" || normalized === "::" || normalized.startsWith("fc") ||
    normalized.startsWith("fd") || normalized.startsWith("fe8") || normalized.startsWith("fe9") ||
    normalized.startsWith("fea") || normalized.startsWith("feb");
}

async function validatePublicUrl(raw: string): Promise<URL> {
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error("仅支持无内嵌凭据的公开 HTTP/HTTPS 地址");
  }
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("不允许访问本地或内部网络地址");
  }
  const addresses = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some((item) => privateIp(item.address))) {
    throw new Error("目标地址解析到保留或内部网络，已停止采集");
  }
  return url;
}

async function limitedText(response: Response): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new Error("页面超过 1.5 MB 安全上限，请改为手动导入所需片段");
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { merged.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(merged);
}

async function safeFetch(raw: string): Promise<{ response: Response; url: URL }> {
  let url = await validatePublicUrl(raw);
  for (let depth = 0; depth < 4; depth += 1) {
    const response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "text/html,text/plain" },
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) throw new Error("页面重定向缺少目标地址");
      url = await validatePublicUrl(new URL(location, url).toString());
      continue;
    }
    return { response, url };
  }
  throw new Error("页面重定向次数过多");
}

export async function importPublicPage(rawUrl: string) {
  const initial = await validatePublicUrl(rawUrl);
  const robotsUrl = new URL("/robots.txt", initial.origin).toString();
  let robotsResponse: Response;
  try {
    robotsResponse = (await safeFetch(robotsUrl)).response;
  } catch {
    throw new Error("无法读取目标站点 robots.txt，本次未采集页面");
  }
  if (robotsResponse.ok) {
    const robots = robotsParser(robotsUrl, (await limitedText(robotsResponse)).slice(0, 200_000));
    if (robots.isAllowed(initial.toString(), USER_AGENT) === false) {
      throw new Error("目标站点 robots.txt 不允许采集该页面");
    }
  } else if (![404, 410].includes(robotsResponse.status)) {
    throw new Error(`robots.txt 返回 HTTP ${robotsResponse.status}，本次未采集页面`);
  }

  const { response, url } = await safeFetch(initial.toString());
  if (!response.ok) throw new Error(`公开页面返回 HTTP ${response.status}，未绕过访问控制`);
  const contentType = response.headers.get("content-type") ?? "";
  if (!/text\/html|text\/plain|application\/xhtml/i.test(contentType)) {
    throw new Error("仅支持公开网页或纯文本页面");
  }
  const body = await limitedText(response);
  if (/text\/plain/i.test(contentType)) {
    const text = body.trim();
    if (text.length < 30) throw new Error("页面可提取文本过少");
    return { title: url.hostname, text: text.slice(0, 100_000), finalUrl: url.toString() };
  }
  const $ = cheerio.load(body);
  $("script,style,noscript,svg,nav,footer,iframe,form").remove();
  const title = $("meta[property='og:title']").attr("content") || $("title").first().text().trim() || url.hostname;
  const description = $("meta[name='description']").attr("content") ?? "";
  const root = $("article").first().length ? $("article").first() : $("main").first().length ? $("main").first() : $("body");
  const text = `${description}\n${root.text().replace(/\s+/g, " ").trim()}`.trim();
  if (text.length < 30) throw new Error("页面可提取文本过少，请手动粘贴授权片段");
  return { title: title.slice(0, 240), text: text.slice(0, 100_000), finalUrl: url.toString() };
}
