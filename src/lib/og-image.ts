/**
 * Foto dos DESTAQUES (fase 3) — a imagem que o próprio veículo escolheu pra
 * matéria (`og:image`, a mesma da prévia de link compartilhado).
 *
 * Decisões (dez/2026, Ayrton):
 *  - HOTLINK: o email carrega a imagem direto do site do veículo, com crédito
 *    "Foto: <veículo>" e link pra matéria — o uso de prévia de link pra que o
 *    og:image existe. Não copiamos a imagem pra nenhum armazenamento nosso.
 *  - WebP ACEITO (Gmail/Apple Mail mostram; Outlook de Windows não — aceito).
 *  - Só destaques ganham foto; rápidas, modo resumo e briefings antigos não.
 *
 * Tudo aqui é FAIL-SOFT: qualquer dúvida → sem foto. Melhor um destaque sem
 * imagem do que um quadro quebrado no email.
 *
 * Limite honesto: o filtro pega padrão de site (logo/placeholder/repetida), mas
 * NÃO detecta foto de banco de imagens — essa ainda é a escolha do veículo.
 */

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/** Tempo máximo por destaque (página + checagem da imagem). O "Gerar agora"
 *  roda síncrono — não pode esperar site lento. */
const PAGE_TIMEOUT_MS = 4000;
const IMAGE_TIMEOUT_MS = 3000;
/** O og:image fica no <head>; não precisa baixar a página inteira. */
const MAX_HTML_BYTES = 300_000;
/** Abaixo disso costuma ser logo/ícone, não foto de matéria. */
export const MIN_IMAGE_BYTES = 15_000;

const ACCEPTED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

/** Trechos de URL que denunciam imagem padrão do site (não da matéria). */
//  Palavra INTEIRA do caminho (separada por / _ - .): "silicon-valley.jpg" não
//  é ícone, "site-logo.png" é logo.
const GENERIC_PATTERN =
  /(^|[/_\-.])(logos?|logomarca|default|padrao|placeholder|avatar|favicon|icons?|sprite|blank|no[-_]?image|sem[-_]?imagem|og[-_]?default|share[-_]?default|compartilhamento)(?=[/_\-.]|$)/i;

/** Decodifica as entidades HTML que aparecem em atributo `content` (o CNN, por
 *  exemplo, devolve `?w=1200&amp;h=630`). */
export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Lê o valor `content` de um <meta> pela `property`/`name`, em qualquer ordem
 *  de atributos. */
function metaContent(html: string, key: string): string | undefined {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  const keyRe = new RegExp(`(?:property|name)\\s*=\\s*["']${key.replace(/:/g, '\\:')}["']`, 'i');
  for (const tag of tags) {
    if (!keyRe.test(tag)) continue;
    const m = tag.match(/content\s*=\s*"([^"]*)"/i) ?? tag.match(/content\s*=\s*'([^']*)'/i);
    if (m?.[1]?.trim()) return m[1].trim();
  }
  return undefined;
}

/**
 * Extrai a foto da matéria do HTML: og:image:secure_url → og:image →
 * twitter:image. Decodifica entidades, resolve URL relativa contra a página e
 * exige https. Descarta imagem com cara de padrão do site. Pura (testada).
 */
export function extractOgImage(html: string, pageUrl: string): string | null {
  const raw =
    metaContent(html, 'og:image:secure_url') ??
    metaContent(html, 'og:image') ??
    metaContent(html, 'twitter:image') ??
    metaContent(html, 'twitter:image:src');
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(decodeEntities(raw), pageUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (/\.svg(\?|$)/i.test(url.pathname)) return null;
  if (isLikelyGenericImage(url.href, pageUrl)) return null;
  // Largura declarada pequena = miniatura/ícone.
  const w = Number(metaContent(html, 'og:image:width'));
  if (Number.isFinite(w) && w > 0 && w < 400) return null;
  return url.href;
}

/** Nome do site a partir do host: "www.brasilinovador.com.br" → "brasilinovador". */
function siteBrand(host: string): string {
  const parts = host.toLowerCase().replace(/^www\./, '').split('.');
  return parts[0] ?? '';
}

/** A URL tem cara de imagem padrão do site? Olha só o caminho do arquivo —
 *  domínio com "logo" não conta. Com `pageUrl`, também pega a arte com o NOME
 *  DO SITE (ex: brasilinovador.com.br → "brasil-inovador-11.jpg", a mesma em
 *  toda matéria): nome do arquivo sem números/separadores = nome do site. */
export function isLikelyGenericImage(imageUrl: string, pageUrl?: string): boolean {
  try {
    const { pathname } = new URL(imageUrl);
    if (GENERIC_PATTERN.test(pathname)) return true;
    if (pageUrl) {
      const brand = siteBrand(new URL(pageUrl).hostname);
      const file = (pathname.split('/').pop() ?? '').replace(/\.[a-z0-9]+$/i, '');
      const bare = file.toLowerCase().replace(/[^a-z]/g, '');
      if (brand.length >= 4 && bare === brand) return true;
    }
    return false;
  } catch {
    return true;
  }
}

/** A resposta da imagem serve pro email? 200 + tipo aceito + tamanho mínimo
 *  (quando o servidor informa). Decide pelo tipo REAL, não pela extensão. Pura. */
export function acceptImageResponse(r: {
  status: number;
  contentType: string | null;
  contentLength: string | null;
}): boolean {
  if (r.status !== 200) return false;
  const type = (r.contentType ?? '').split(';')[0].trim().toLowerCase();
  if (!ACCEPTED_TYPES.includes(type)) return false;
  const len = Number(r.contentLength);
  if (r.contentLength !== null && Number.isFinite(len) && len < MIN_IMAGE_BYTES) return false;
  return true;
}

/**
 * Mesma imagem em 2+ destaques da edição = padrão do site (ex: arte genérica
 * do veículo), não foto da matéria → remove de todos. Pura.
 */
export function dropSharedImages<T extends { imagem_url?: string }>(items: T[]): T[] {
  const count = new Map<string, number>();
  for (const it of items) if (it.imagem_url) count.set(it.imagem_url, (count.get(it.imagem_url) ?? 0) + 1);
  return items.map((it) => {
    if (!it.imagem_url || (count.get(it.imagem_url) ?? 0) < 2) return it;
    const { imagem_url: _drop, ...rest } = it;
    return rest as T;
  });
}

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal, redirect: 'follow' });
  } finally {
    clearTimeout(timer);
  }
}

/** Lê só o começo da página (o <head> com as metas), sem baixar tudo. */
async function readHead(res: Response): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let html = '';
  let bytes = 0;
  try {
    while (bytes < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      html += decoder.decode(value, { stream: true });
      if (/<\/head>/i.test(html)) break;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return html;
}

/** Confere se a imagem abre e é foto de verdade. HEAD primeiro; se o servidor
 *  não aceita HEAD (405/501), um GET só até os cabeçalhos. */
async function imageWorks(imageUrl: string): Promise<boolean> {
  const headers = { 'user-agent': USER_AGENT, accept: 'image/*' };
  let res = await fetchWithTimeout(imageUrl, { method: 'HEAD', headers }, IMAGE_TIMEOUT_MS);
  if (res.status === 405 || res.status === 501) {
    res = await fetchWithTimeout(imageUrl, { method: 'GET', headers }, IMAGE_TIMEOUT_MS);
    res.body?.cancel().catch(() => {});
  }
  return acceptImageResponse({
    status: res.status,
    contentType: res.headers.get('content-type'),
    contentLength: res.headers.get('content-length'),
  });
}

/** Foto da matéria pronta pro email, ou null (qualquer falha = sem foto). */
export async function fetchArticleImage(pageUrl: string): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(
      pageUrl,
      { method: 'GET', headers: { 'user-agent': USER_AGENT, accept: 'text/html' } },
      PAGE_TIMEOUT_MS,
    );
    if (!res.ok) {
      res.body?.cancel().catch(() => {});
      return null;
    }
    const img = extractOgImage(await readHead(res), res.url || pageUrl);
    if (!img) return null;
    return (await imageWorks(img)) ? img : null;
  } catch {
    return null;
  }
}

/**
 * Busca a foto de cada DESTAQUE em paralelo e devolve os itens com
 * `imagem_url` preenchida onde deu certo. Rápidas passam intactas. Fotos
 * repetidas entre destaques são removidas (padrão do site).
 */
export async function attachDestaqueImages<T extends { formato?: string; url: string; imagem_url?: string }>(
  items: T[],
): Promise<{ items: T[]; tried: number; found: number }> {
  const idx = items.map((it, i) => (it.formato === 'destaque' ? i : -1)).filter((i) => i >= 0);
  const imgs = await Promise.all(idx.map((i) => fetchArticleImage(items[i].url)));
  const withImgs = items.map((it) => ({ ...it }));
  idx.forEach((i, k) => {
    if (imgs[k]) withImgs[i].imagem_url = imgs[k]!;
  });
  const out = dropSharedImages(withImgs);
  return { items: out, tried: idx.length, found: out.filter((it) => it.imagem_url).length };
}
