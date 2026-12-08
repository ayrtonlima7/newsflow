import { getProvider, extractJson } from './providers';
import { buildCurateFromResultsPrompt, buildSearchQueries, canBeDestaque } from '../prompts/curate';
import { calculateCost } from './pricing';
import { validateSelectedLeniently, type DroppedItem } from './url-validation';
import { attachDestaqueImages } from './og-image';
import { tavilySearchMany, tavilyExtract, type SearchResult } from './search';
import { googleNewsSearchMany } from './search-rss';
import { serperSearchMany } from './search-serper';
import { renderEmailHtml } from './email-template';
import type { Profile, Briefing, BriefingItem, EmailOutput } from './types';
import { janelaParaPerfil } from './types';
import { normalizeLocale, type Locale } from './i18n';
import { hasIgnorarPreset, ignorarPresetSlug } from './onboarding-options';

/** Domínios de qualidade em português por idioma. ~100 fontes: Brasil,
 *  Portugal/lusofonia e internacionais com edição em pt. O índice `news` da
 *  Tavily é global/inglês por padrão — pra usuários pt isso devolve lixo dos EUA
 *  sem restrição. en/es ficam globais (sem lista).
 *  Mantenha sincronizado com DOMAIN_CATALOG em domain-derivation.ts. */
/** Veículos BRASILEIROS. Separados dos estrangeiros/lusófonos porque a regra
 *  "Notícias internacionais" do `ignorar` usa SÓ esta parte como lista permitida. */
const PT_DOMAINS_BR: string[] = [
    // Notícia geral / Política (29)
    'g1.globo.com', 'oglobo.globo.com', 'uol.com.br', 'folha.uol.com.br',
    'estadao.com.br', 'cnnbrasil.com.br', 'terra.com.br', 'metropoles.com',
    'r7.com', 'band.uol.com.br', 'cartacapital.com.br', 'gazetadopovo.com.br',
    'poder360.com.br', 'agenciabrasil.ebc.com.br', 'brasil.elpais.com',
    'jovempan.com.br', 'ig.com.br', 'istoe.com.br', 'revistaforum.com.br',
    'nexojornal.com.br', 'theintercept.com.br', 'antagonista.com.br',
    'crusoe.com.br', 'jota.info', 'brasil247.com', 'brasildefato.com.br',
    'revistapiaui.com.br', 'noticias.r7.com', 'epoca.globo.com',
    // Esporte (11)
    'ge.globo.com', 'lance.com.br', 'espn.com.br', 'trivela.com.br',
    'sportv.globo.com', 'cbf.com.br', 'futebolinterior.com.br',
    'torcedores.com', 'ogol.com.br', 'superesportes.com.br', 'placar.uol.com.br',
    // Economia / negócios (12)
    'valor.globo.com', 'exame.com', 'infomoney.com.br', 'braziljournal.com',
    'neofeed.com.br', 'moneytimes.com.br', 'forbes.com.br',
    'epocanegocios.globo.com', 'mercadoeconsumo.com.br', 'baguete.com.br',
    'startupi.com.br', 'bloomberglinea.com',
    // Tecnologia (12)
    'tecmundo.com.br', 'canaltech.com.br', 'olhardigital.com.br',
    'tecnoblog.net', 'meiobit.com', 'mobiletime.com.br', 'techtudo.com.br',
    'tudocelular.com', 'showmetech.com.br', 'adrenaline.com.br',
    'techguide.com.br', 'gizmodo.uol.com.br',
    // Ciência / saúde / cultura / entretenimento (16)
    'veja.abril.com.br', 'super.abril.com.br', 'saude.abril.com.br',
    'revistagalileu.globo.com', 'omelete.com.br', 'cinepop.com.br',
    'adorocinema.com', 'inovasocial.com.br', 'megacurioso.com.br',
    'minhavida.com.br', 'rollingstone.com.br', 'gshow.globo.com', 'b9.com.br',
    'spotniks.com', 'hypeness.com.br', 'contigo.uol.com.br',
];

/** Veículos estrangeiros com edição em português + Portugal/lusofonia. */
const PT_DOMAINS_WORLD: string[] = [
    // Mundo / Lusofonia (20)
    'bbc.com/portuguese',
    'dw.com/pt-br', 'rfi.fr/br', 'sputniknewsbrasil.com.br', 'rt.com/brasil',
    'observador.pt', 'publico.pt', 'expresso.pt', 'cnnportugal.iol.pt',
    'sicnoticias.pt', 'rtp.pt', 'tsf.pt', 'dn.pt', 'jornaldenegocios.pt',
    'eco.sapo.pt', 'jornaleconomico.pt', 'visao.pt', 'noticiasaominuto.com',
    'verangola.co.ao', 'ionline.pt',
];

const DOMAINS_BY_LOCALE: Partial<Record<Locale, string[]>> = {
  pt: [...PT_DOMAINS_BR, ...PT_DOMAINS_WORLD],
};

export interface PipelineUsage {
  inputTokens: number;
  outputTokens: number;
  toolTokens: number;
  totalTokens: number;
  groundingRequests: number;
}

export interface PipelineMeta {
  provider: string;
  model: string;
  elapsedSeconds: number;
  usage: PipelineUsage;
  cost: ReturnType<typeof calculateCost>;
  searchQueries?: string[];
  searchResultCount?: number;
  droppedItems?: DroppedItem[];
  hallucinatedUrlsDropped?: number;
}

/** Resolve a lista de domínios pra restrição de busca: usa a lista derivada por
 *  perfil se disponível, senão cai na estática. pt-only; en/es retornam undefined
 *  (sem restrição). */
function resolveDomains(profile: Profile, locale: Locale): string[] | undefined {
  if (locale !== 'pt') return undefined;
  if (profile.dominios_busca && profile.dominios_busca.length > 0) {
    return profile.dominios_busca;
  }
  return DOMAINS_BY_LOCALE[locale];
}

/** Normaliza título pra detecção de duplicata (minúsculo, sem acento/pontuação). */
export function normalizeTitleForDedup(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// --- `ignorar`: filtros determinísticos (antes do LLM) ----------------------
//
// O prompt já manda a IA respeitar o `ignorar`, mas isso é probabilístico. Aqui
// fica a parte que dá pra GARANTIR em código, aplicada ao pool de candidatos
// ANTES da curadoria (o LLM nem vê o item e escolhe outro — mesmo padrão do
// `excludeUrls`). Os estilos ("Conteúdo muito básico", "Opinião e polêmica"...)
// continuam só com a IA: palavra-chave não reconhece estilo.

/** Frase maior que isso é descrição ("conteúdo raso de coach"), não assunto:
 *  match literal quase nunca acontece, então fica só com a IA. */
const IGNORE_TERM_MAX_WORDS = 3;
const IGNORE_TERM_MIN_CHARS = 3;

/** Termos LITERAIS do `ignorar`: só o texto livre (opções prontas ficam de
 *  fora), quebrado em vírgula/ponto-e-vírgula, normalizado (sem acento/caixa),
 *  com 3+ caracteres e até 3 palavras. Sem duplicata. */
export function ignoreTermsFromProfile(
  ignorar: string[] | null | undefined,
  ownInterests: string[] = [],
): string[] {
  // Termo que aparece dentro de um tópico/tema do próprio usuário (ignorar
  // "política" + tópico "política monetária") é contraditório: o filtro estrito
  // derrubaria as notícias do tópico dele. Esses ficam só com a IA.
  const interests = ownInterests.map((i) => ` ${normalizeTitleForDedup(i ?? '')} `);
  const out = new Set<string>();
  for (const raw of ignorar ?? []) {
    if (!raw || ignorarPresetSlug(raw)) continue;
    for (const part of raw.split(/[,;]/)) {
      const term = normalizeTitleForDedup(part);
      if (term.length < IGNORE_TERM_MIN_CHARS) continue;
      if (term.split(' ').length > IGNORE_TERM_MAX_WORDS) continue;
      if (interests.some((i) => i.includes(` ${term} `))) continue;
      out.add(term);
    }
  }
  return [...out];
}

/** Remove resultados cujo TÍTULO contém um termo ignorado como palavra inteira
 *  ("cripto" não derruba "criptografia"). Só o título: o trecho cita muita coisa
 *  de passagem e bloquearia demais. */
export function filterIgnoredResults<T extends { title: string }>(
  results: T[],
  terms: string[],
): { kept: T[]; removed: number } {
  if (terms.length === 0) return { kept: results, removed: 0 };
  const padded = terms.map((t) => ` ${t} `);
  const kept = results.filter((r) => {
    const title = ` ${normalizeTitleForDedup(r.title)} `;
    return !padded.some((t) => title.includes(t));
  });
  return { kept, removed: results.length - kept.length };
}

/** Domínios BRASILEIROS conhecidos pra regra "Notícias internacionais" — serve
 *  pros veículos BR que NÃO são `.br` (exame.com, metropoles.com...); todo `.br`
 *  já passa direto em `isAllowedHost`. = parte BR da lista estática + derivados
 *  do perfil que não sejam estrangeiros (sem caminho, fora da lista mundo, sem
 *  TLD lusófono de fora). */
export function brazilianDomainAllowlist(derived: string[] | null | undefined): string[] {
  const world = new Set(PT_DOMAINS_WORLD);
  const extra = (derived ?? []).filter(
    (d) => d && !d.includes('/') && !world.has(d) && !/\.(pt|ao|mz|cv)$/i.test(d),
  );
  return [...new Set([...PT_DOMAINS_BR, ...extra])];
}

const hostMatches = (host: string, domain: string): boolean => {
  const d = domain.toLowerCase().replace(/^www\./, '').split('/')[0];
  return host === d || host.endsWith(`.${d}`);
};

/** O resultado vem de veículo brasileiro? Ordem importa:
 *  1. host de veículo estrangeiro conhecido → não (vem antes porque
 *     `sputniknewsbrasil.com.br` é `.br` mas é estrangeiro);
 *  2. qualquer `.br` → sim (Serper traz MUITO regional/nicho fora da lista:
 *     correiobraziliense, em.com.br, .gov.br...);
 *  3. senão, só se estiver na lista (pega os BR `.com`: exame, metropoles...).
 *  `null` = não dá pra saber (redirect do Google News RSS, URL inválida) —
 *  quem chama mantém o item. */
export function isAllowedHost(url: string, allowlist: string[]): boolean | null {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
  if (!host || host === 'news.google.com') return null;
  if (PT_DOMAINS_WORLD.some((d) => hostMatches(host, d))) return false;
  if (host.endsWith('.br')) return true;
  return allowlist.some((d) => hostMatches(host, d));
}

/** Regra "Notícias internacionais" (só pt): mantém só veículos brasileiros.
 *  SUAVE de propósito — se sobrarem menos de `min` resultados, não aplica (o
 *  histórico do produto mostra que email vazio é pior que um item de fora; o
 *  prompt ainda segura o assunto). Item de origem desconhecida fica. */
export function filterInternationalSources<T extends { url: string }>(
  results: T[],
  allowlist: string[],
  min: number,
): { kept: T[]; removed: number; foreign: number; applied: boolean } {
  const kept = results.filter((r) => isAllowedHost(r.url, allowlist) !== false);
  const foreign = results.length - kept.length;
  if (foreign === 0 || kept.length < min) {
    return { kept: results, removed: 0, foreign, applied: false };
  }
  return { kept, removed: foreign, foreign, applied: true };
}

/**
 * Remove itens duplicados DENTRO do mesmo briefing. O LLM às vezes seleciona a
 * mesma matéria 2× (URL idêntica) ou a mesma notícia por fontes diferentes
 * (título quase idêntico). Mantém a 1ª ocorrência. (Dedup entre EDIÇÕES é outro
 * mecanismo, via `excludeUrls`.)
 */
export function dedupeItems<T extends { url: string; titulo: string }>(itens: T[]): T[] {
  const seenUrl = new Set<string>();
  const seenTitle = new Set<string>();
  const out: T[] = [];
  for (const it of itens) {
    const url = (it.url ?? '').replace(/\/+$/, '').toLowerCase();
    const title = normalizeTitleForDedup(it.titulo ?? '');
    if (seenUrl.has(url) || (title.length > 0 && seenTitle.has(title))) continue;
    seenUrl.add(url);
    if (title) seenTitle.add(title);
    out.push(it);
  }
  return out;
}

/**
 * Gera o briefing em 2 passos:
 *   1. Tavily busca conteúdo REAL e fresco (URLs verdadeiras + datas).
 *   2. DeepSeek (CURATE_LLM_PROVIDER) seleciona e escreve resumos densos —
 *      só pode usar URLs da lista, então não há alucinação de link.
 */
export async function generateBriefing(
  profile: Profile,
  opts: { excludeUrls?: Set<string>; excludeTitles?: string[] } = {},
): Promise<{ briefing: Briefing; meta: PipelineMeta }> {
  // Frequência + estilo de leitura (resumo = zero destaques).
  const janela = janelaParaPerfil(profile);
  const locale = normalizeLocale(profile.idioma);
  const t0 = Date.now();
  const since = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;

  // --- Passo 1: busca real. SEARCH_PROVIDER: 'tavily' (kill-switch — busca só
  //     Tavily, pro caso do Serper cair) | 'rss' (só Google News RSS) | 'serper'
  //     (só Serper) | ausente/'merge' = FAN-OUT (default): Serper (principal,
  //     datado) + RSS (cobertura de nicho/local), com Tavily como rede de
  //     segurança se os dois vierem MUITO pouco. Trocado de Tavily→Serper como
  //     fonte principal em 12/ago/2026: medido que o Tavily passou a devolver
  //     0% de data nas queries reais (era ~74% no deploy de jul), enquanto o
  //     Serper devolve ~100% — e a URL real do Serper (não é redirect como o
  //     RSS) destrava o /extract do Tavily pra corpo denso em qualquer fonte. ---
  const searchProvider =
    process.env.SEARCH_PROVIDER === 'tavily' ||
    process.env.SEARCH_PROVIDER === 'rss' ||
    process.env.SEARCH_PROVIDER === 'serper'
      ? process.env.SEARCH_PROVIDER
      : 'merge';
  const queries = buildSearchQueries(profile, locale);
  if (queries.length === 0) {
    throw new Error('curate: nenhuma query de busca derivada do perfil');
  }

  const ignoreInternational = locale === 'pt' && hasIgnorarPreset(profile.ignorar, 'international');

  const searchTavily = async (): Promise<SearchResult[]> => {
    const restrictedDomains = resolveDomains(profile, locale);
    let res = await tavilySearchMany(queries, {
      days: janela.janelaDias,
      maxResults: 12,
      topic: 'news',
      includeDomains: restrictedDomains,
    });
    // Fallback: busca restrita a domínios (pt) veio MUITO pouco → refaz SEM
    // restrição (global) e mescla (preferência BR primeiro). Só dispara quando
    // faltou conteúdo de verdade — nicho internacional não tem cobertura BR.
    // Quem pediu pra ignorar "Notícias internacionais" não quer a busca global
    // (que traz veículo estrangeiro): fica com o que a restrição BR achou.
    if (restrictedDomains && res.length < janela.itemsMin && !ignoreInternational) {
      console.warn(
        `[curate] busca restrita a domínios devolveu ${res.length} (< itemsMin ${janela.itemsMin}) — refazendo SEM restrição (fallback global)`,
      );
      const global = await tavilySearchMany(queries, { days: janela.janelaDias, maxResults: 12, topic: 'news' });
      const seen = new Set(res.map((r) => r.url));
      res = [...res, ...global.filter((r) => !seen.has(r.url))];
    }
    return res;
  };
  const searchRss = (): Promise<SearchResult[]> =>
    googleNewsSearchMany(queries, { days: janela.janelaDias, maxResults: 10 }, locale);
  const searchSerper = (): Promise<SearchResult[]> =>
    serperSearchMany(queries, { days: janela.janelaDias, maxResults: 10 }, locale);

  // Teto do pool mesclado pra não estourar o prompt do LLM.
  const MERGE_CAP = 50;
  const tSearch = Date.now();
  let rawResults: SearchResult[];
  if (searchProvider === 'tavily') {
    rawResults = await searchTavily();
    console.log(
      `[timing] Tavily (${queries.length} queries): ${((Date.now() - tSearch) / 1000).toFixed(1)}s → ${rawResults.length} | total ${since()}`,
    );
  } else if (searchProvider === 'rss') {
    rawResults = await searchRss();
    console.log(
      `[timing] Google News RSS (${queries.length} queries): ${((Date.now() - tSearch) / 1000).toFixed(1)}s → ${rawResults.length} | total ${since()}`,
    );
  } else if (searchProvider === 'serper') {
    rawResults = await searchSerper();
    console.log(
      `[timing] Serper (${queries.length} queries): ${((Date.now() - tSearch) / 1000).toFixed(1)}s → ${rawResults.length} | total ${since()}`,
    );
  } else {
    const [ser, rss] = await Promise.all([searchSerper(), searchRss()]);
    const seen = new Set(ser.map((r) => r.url));
    rawResults = [...ser, ...rss.filter((r) => !seen.has(r.url))];
    // Rede de segurança: Serper+RSS vieram MUITO pouco (ex: chave sem saldo,
    // instabilidade momentânea) → complementa com Tavily antes de devolver vazio.
    if (rawResults.length < janela.itemsMin) {
      console.warn(
        `[curate] Serper+RSS devolveram ${rawResults.length} (< itemsMin ${janela.itemsMin}) — complementando com Tavily (rede de segurança)`,
      );
      const tav = await searchTavily();
      const seen2 = new Set(rawResults.map((r) => r.url));
      rawResults = [...rawResults, ...tav.filter((r) => !seen2.has(r.url))];
    }
    rawResults = rawResults.slice(0, MERGE_CAP);
    console.log(
      `[timing] fan-out Serper(${ser.length})+RSS(${rss.length})→${rawResults.length}/cap${MERGE_CAP}: ${((Date.now() - tSearch) / 1000).toFixed(1)}s | total ${since()}`,
    );
  }

  // --- Dedup entre entregas: remove URLs que o usuário já recebeu nas edições
  //     recentes ANTES do LLM ver (assim ele escolhe alternativas frescas em vez
  //     de re-selecionar a mesma matéria que continua relevante). Melhor menos
  //     itens novos que repetir o de ontem. ---
  if (opts.excludeUrls && opts.excludeUrls.size > 0) {
    const before = rawResults.length;
    rawResults = rawResults.filter((r) => !opts.excludeUrls!.has(r.url));
    const removed = before - rawResults.length;
    if (removed > 0) {
      console.log(`[curate] dedup: ${removed} resultado(s) já enviado(s) removido(s) (${rawResults.length} restantes)`);
    }
  }

  // --- `ignorar` determinístico: antes do /extract (não gasta crédito com o
  //     que vai ser descartado) e antes do LLM (ele escolhe outro no lugar). ---
  const ignoreTerms = ignoreTermsFromProfile(profile.ignorar, [
    ...(profile.topicos ?? []),
    ...(profile.topicos_busca ?? []),
    ...(profile.tema ?? []),
  ]);
  if (ignoreTerms.length > 0) {
    const { kept, removed } = filterIgnoredResults(rawResults, ignoreTerms);
    rawResults = kept;
    if (removed > 0) {
      console.log(
        `[curate] ignorar: ${removed} resultado(s) com termo ignorado no título removido(s) [${ignoreTerms.join(', ')}] (${rawResults.length} restantes)`,
      );
    }
  }
  if (ignoreInternational) {
    const intl = filterInternationalSources(
      rawResults,
      brazilianDomainAllowlist(profile.dominios_busca),
      janela.itemsMin,
    );
    if (intl.applied) {
      rawResults = intl.kept;
      console.log(
        `[curate] ignorar internacionais: ${intl.removed} resultado(s) de veículo de fora removido(s) (${rawResults.length} restantes)`,
      );
    } else if (intl.foreign > 0) {
      console.warn(
        `[curate] ignorar internacionais: ${intl.foreign} resultado(s) de veículo de fora MANTIDO(s) — filtrar deixaria < itemsMin ${janela.itemsMin}; o prompt segura o assunto`,
      );
    }
  }

  if (rawResults.length === 0) {
    // Sem resultados — retorna briefing vazio (delivery vira skipped_empty).
    return {
      briefing: { data_referencia: janela.todayISO, itens: [] },
      meta: {
        provider: `${searchProvider}+none`,
        model: '-',
        elapsedSeconds: (Date.now() - t0) / 1000,
        usage: emptyUsage(),
        cost: calculateCost('', emptyUsage()),
        searchQueries: queries,
        searchResultCount: 0,
      },
    };
  }

  // --- Passo 1.5: enriquecer com texto completo (raw_content) pra corpo denso.
  //     Nem Serper nem Tavily(quando usado) devolvem o texto completo na busca —
  //     só snippet — então extraímos sob demanda os TOP candidatos (rawResults já
  //     vem ordenado por score desc) que vieram SEM texto. Confirmado (12/ago):
  //     URLs do Serper são reais (não redirect) → o /extract do Tavily funciona
  //     nelas normalmente. Limita a itemsMax+5 pra bound de custo (~0,2
  //     crédito/URL): o LLM seleciona dos mais bem ranqueados de qualquer forma.
  //     Fail-soft: sem texto, o corpo cai pro snippet. ---
  // Extração só nos itens com URL REAL e sem texto ainda. Links-redirect do Google
  // News (RSS) o /extract do Tavily não resolve — ficam de fora (corpo no snippet;
  // Tier 1.5 resolverá o redirect). No modo 'rss' puro, pula tudo.
  const extractCandidates =
    process.env.SKIP_EXTRACT === '1' || searchProvider === 'rss'
      ? []
      : rawResults
          .filter((r) => !r.rawContent && !r.url.includes('news.google.com'))
          .slice(0, janela.itemsMax + 5)
          .map((r) => r.url);
  if (extractCandidates.length > 0) {
    const tExtract = Date.now();
    const extracted = await tavilyExtract(extractCandidates);
    let enriched = 0;
    for (const r of rawResults) {
      const raw = extracted.get(r.url);
      if (raw && !r.rawContent) {
        r.rawContent = raw;
        enriched++;
      }
    }
    console.log(
      `[timing] Tavily extract (${extractCandidates.length} URLs → ${enriched} ok): ${((Date.now() - tExtract) / 1000).toFixed(1)}s | total ${since()}`,
    );
  }

  // --- Passo 2: curadoria via LLM (sem web search). DeepSeek escolhe dos
  //     resultados crus; validamos SÓ os selecionados depois (mais rápido). ---
  const provider = await getProvider(
    process.env.CURATE_LLM_PROVIDER ?? process.env.LLM_PROVIDER,
  );
  const { system, user } = buildCurateFromResultsPrompt(profile, rawResults, locale, opts.excludeTitles ?? []);
  const tCurate = Date.now();
  const result = await provider.complete({
    system,
    messages: [{ role: 'user', content: user }],
    webSearch: false,
    maxTokens: 8192,
    jsonMode: true,
  });
  console.log(
    `[timing] DeepSeek curate (${provider.model}): ${((Date.now() - tCurate) / 1000).toFixed(1)}s | out=${result.usage.outputTokens}tok | total ${since()}`,
  );
  const elapsedSeconds = (Date.now() - t0) / 1000;
  if (!result.text.trim()) {
    throw new Error('curate: resposta vazia do modelo');
  }
  const briefing = extractJson<Briefing>(result.text);

  // (A sanitização dos textos — tirar URL/link que o LLM enfiou — agora roda
  //  dentro de normalizeItemStructure, campo a campo, na resolução por id abaixo.)

  // --- Resolução por ÍNDICE (anti-alucinação): o LLM escolhe pelo número [N] do
  //     resultado (id), não copiando URL — isso elimina o erro de copiar URLs
  //     longas (redirects do Google News/RSS) que antes caíam como "alucinadas".
  //     O código resolve id → resultado real e preenche url/fonte/data dali
  //     (ground truth). Item com id inválido é descartado. ---
  const beforeCount = (briefing.itens ?? []).length;
  let emptyDropped = 0;
  let destaquesRebaixados = 0;
  briefing.itens = (briefing.itens ?? []).flatMap((raw) => {
    const id = (raw as { id?: number }).id;
    const src =
      typeof id === 'number' && id >= 1 && id <= rawResults.length ? rawResults[id - 1] : undefined;
    if (!src) {
      console.warn(`[curate] item descartado (id inválido: ${JSON.stringify(id)}): "${raw.titulo}"`);
      return [];
    }
    // Estrutura (fase 1): valida destaque × rápida. Destaque só com texto REAL
    // da matéria e dentro do frescor (canBeDestaque) — senão é rebaixado pra
    // rápida. Também limpa URL/markdown de todos os campos de texto.
    // Modo resumo (destaquesMax 0): nada pode ser destaque, nem se a IA tentar.
    const item = normalizeItemStructure(raw, janela.destaquesMax > 0 && canBeDestaque(src, janela.cutoffISO));
    if (raw.formato === 'destaque' && item.formato !== 'destaque') destaquesRebaixados++;
    if (!item.corpo) {
      emptyDropped++;
      console.warn(`[curate] item descartado (sem texto): "${item.titulo}"`);
      return [];
    }
    item.url = src.url;
    if (src.sourceName) item.fonte = src.sourceName; // fonte real (ex: <source> do RSS)
    // Data = SEMPRE a da fonte (ground truth). Se a fonte não tem data, NÃO
    // confiamos na que o LLM inferiu (ele datava matéria velha como recente) —
    // vira sem-data e o frescor decide. Mata o "evergreen datado de hoje".
    item.data_publicacao = src.publishedDate ?? '';
    delete (item as { id?: number }).id;
    // Foto só vem do site do veículo (attachDestaqueImages), nunca da IA.
    delete (item as { imagem_url?: string }).imagem_url;
    return [item];
  });
  const hallucinatedUrlsDropped = beforeCount - briefing.itens.length - emptyDropped;
  // Teto de destaques (o LLM às vezes passa do pedido): o excedente vira rápida.
  briefing.itens = capDestaques(briefing.itens, janela.destaquesMax);
  if (destaquesRebaixados > 0) {
    console.warn(`[curate] ${destaquesRebaixados} destaque(s) rebaixado(s) pra rápida (sem texto real da matéria ou fora do frescor)`);
  }

  // --- Dedup DENTRO do briefing: o LLM às vezes repete a mesma matéria (URL
  //     idêntica) ou a mesma notícia por fontes diferentes (título quase igual).
  //     Remove duplicatas mantendo a 1ª. (Era o bug do "artigo repetido".) ---
  const beforeDedup = briefing.itens.length;
  briefing.itens = dedupeItems(briefing.itens);
  const dupDropped = beforeDedup - briefing.itens.length;
  if (dupDropped > 0) {
    console.warn(`[curate] ${dupDropped} item(s) duplicado(s) removido(s) (mesma URL/título no mesmo briefing)`);
  }

  // --- Dedup CROSS-EDIÇÃO por título (plano G, backstop determinístico): o LLM
  //     já recebe a lista "JÁ ENVIADOS" e deve pular histórias repetidas (inclusive
  //     reescritas — semântico); aqui pegamos as que escaparam com título ~idêntico
  //     ao de edições recentes. (A `excludeUrls` cobre URL idêntica; isto cobre a
  //     mesma história por outra fonte/URL.) ---
  if (opts.excludeTitles?.length) {
    const enviados = new Set(opts.excludeTitles.map(normalizeTitleForDedup).filter(Boolean));
    const antes = briefing.itens.length;
    briefing.itens = briefing.itens.filter((it) => {
      const dup = enviados.has(normalizeTitleForDedup(it.titulo));
      if (dup) console.warn(`[curate] cross-edição: descartado (história já enviada): "${it.titulo}"`);
      return !dup;
    });
    const crossDropped = antes - briefing.itens.length;
    if (crossDropped > 0) {
      console.log(`[curate] dedup cross-edição: ${crossDropped} item(s) já enviado(s) removido(s)`);
    }
  }

  // (A data ground-truth da fonte já foi aplicada na resolução por id acima:
  // quando a fonte não tem data, o item fica SEM-DATA — não confiamos na inferida.)

  // --- Frescor: corte estrito (preferência) + degradação graciosa ---
  const fresh0 = filterByFreshness(briefing.itens, janela.cutoffISO);
  const undated = fresh0.undated;
  const { datedFresh, trulyStale, reabsorbed } = reabsorbFromGrace(
    fresh0.datedFresh,
    fresh0.staleDropped,
    { cutoffISO: janela.cutoffISO, cutoffGraceISO: janela.cutoffGraceISO, itemsMin: janela.itemsMin },
  );
  if (reabsorbed.length > 0) {
    console.log(
      `[curate] frescor: ${reabsorbed.length} item(s) reabsorvido(s) da folga (poucos recentes; estrito ${janela.cutoffISO}, folga até ${janela.cutoffGraceISO})`,
    );
  }
  if (trulyStale.length > 0) {
    console.warn(`[curate] ${trulyStale.length} item(s) descartado(s) por frescor (cutoff ${janela.cutoffISO}):`);
    for (const d of trulyStale) {
      console.warn(`  - "${d.item.titulo}" → ${d.reason}`);
    }
  }

  // Ordem de exibição: principais por recência, preenchimento-por-área (relevância
  // "Baixa") por último. Sem isso o frescor era keep/drop binário e um item antigo
  // com score alto aparecia acima de uma notícia de hoje.
  const freshItems = sortForDisplay(datedFresh);

  // PREENCHIMENTO sem-data, COM TETO. "Sem data" quase sempre é só o Tavily não
  // ter devolvido a data (quirk — não data nem matéria de hoje), então INCLUI
  // itens frescos: derrubar tudo deixava perfis estreitos com email VAZIO. Então
  // usamos como filler em toda cadência (não ficar vazio), mas CAPADO em ~metade
  // do mínimo pra a edição não virar 100% idade-desconhecida. Vão por último
  // (após os datados). O repetido-velho — a queixa real — é barrado pelo dedup
  // cross-edição (plano G), não por cortar sem-data.
  const undatedCap = Math.ceil(janela.itemsMin / 2);
  let undatedKept = 0;
  if (freshItems.length < janela.itemsMin && undated.length > 0) {
    undatedKept = Math.min(janela.itemsMin - freshItems.length, undated.length, undatedCap);
    freshItems.push(...undated.slice(0, undatedKept));
  }
  const undatedDropped = undated.length - undatedKept;
  if (undatedDropped > 0) {
    console.warn(`[curate] ${undatedDropped} item(s) sem data descartado(s) (mantidos ${undatedKept}, teto ${undatedCap}, datados=${datedFresh.length}, itemsMin=${janela.itemsMin})`);
  }

  // --- Validação LENIENTE só dos selecionados (~7, não 32) ---
  // Tavily já garante URL real; só descartamos link genuinamente morto (404/410/
  // DNS/recusado). 403/401/timeout = mantém (site bloqueia bot mas abre no browser).
  // Em PARALELO: fotos dos destaques (fase 3) — og:image da matéria, fail-soft
  // (qualquer dúvida = sem foto). Kill-switch sem deploy: SKIP_IMAGES=1.
  const tValidate = Date.now();
  const skipImages = process.env.SKIP_IMAGES === '1';
  const [{ kept: keptRaw, deadDropped }, imgs] = await Promise.all([
    validateSelectedLeniently(freshItems),
    skipImages
      ? Promise.resolve(null)
      : attachDestaqueImages(freshItems).then((r) => {
          console.log(
            `[timing] fotos dos destaques (${r.found}/${r.tried} com foto): ${((Date.now() - tValidate) / 1000).toFixed(1)}s | total ${since()}`,
          );
          return r;
        }),
  ]);
  console.log(
    `[timing] validação leniente (${freshItems.length} links): ${((Date.now() - tValidate) / 1000).toFixed(1)}s | total ${since()}`,
  );
  const imgByUrl = new Map((imgs?.items ?? []).filter((i) => i.imagem_url).map((i) => [i.url, i.imagem_url!]));
  const kept = keptRaw.map((it) => (imgByUrl.has(it.url) ? { ...it, imagem_url: imgByUrl.get(it.url) } : it));
  if (deadDropped.length > 0) {
    console.warn(`[curate] ${deadDropped.length} item(s) descartado(s) por link morto:`);
    for (const d of deadDropped) {
      console.warn(`  - "${d.item.titulo}" → ${d.reason} (${d.item.url})`);
    }
  }

  // Destaques no topo, rápidas embaixo (ordem estável: dentro de cada grupo
  // vale a ordem de exibição já calculada). O índice final é o que a página de
  // compartilhamento usa (/n/[id]/[index]), então a ordem tem de ser a do email.
  briefing.itens = orderForEdition(kept).map((item) => ({ ...item, urlStatus: 'verified' as const }));
  const nDestaques = briefing.itens.filter((i) => i.formato === 'destaque').length;

  const cost = calculateCost(provider.model, result.usage);
  console.log(
    `[curate] final: ${briefing.itens.length} item(s) (${nDestaques} destaque(s) + ${briefing.itens.length - nDestaques} rápida(s)) | search→${rawResults.length}, IA selecionou→${beforeCount}, alucinadas→${hallucinatedUrlsDropped}, dup→${dupDropped}, stale→${trulyStale.length}, reabsorvidos→${reabsorbed.length}, sem-data-dropados→${undatedDropped}, link-morto→${deadDropped.length}`,
  );

  return {
    briefing,
    meta: {
      // Label da fonte real de busca + LLM (ex: "merge+deepseek" = fan-out
      // Serper+RSS). Era hardcoded "tavily+…" e ficou enganoso após a troca
      // pro Serper — auditoria de briefing precisa refletir a fonte de verdade.
      provider: `${searchProvider}+${provider.name}`,
      model: provider.model,
      elapsedSeconds,
      usage: result.usage,
      cost,
      searchQueries: queries,
      searchResultCount: rawResults.length,
      ...(hallucinatedUrlsDropped > 0 ? { hallucinatedUrlsDropped } : {}),
    },
  };
}

function emptyUsage(): PipelineUsage {
  return {
    inputTokens: 0,
    outputTokens: 0,
    toolTokens: 0,
    totalTokens: 0,
    groundingRequests: 0,
  };
}

/**
 * Classifica itens por frescor em três baldes. Roda ANTES da validação de URL.
 *
 *   - data válida (YYYY-MM-DD) dentro da janela → `datedFresh` (preferidos).
 *   - data válida e < cutoffISO → `staleDropped` (antigo confirmado, descartado).
 *   - data ausente/inválida → `undated`. NÃO é descartado aqui, mas também não é
 *     "fresco datado": o chamador o usa só como PREENCHIMENTO quando faltam
 *     datados (evita ensaio atemporal sem data dominar a edição → sensação de
 *     notícia velha), mantendo recall em dia fraco.
 */
export function filterByFreshness(
  items: BriefingItem[],
  cutoffISO: string,
): { datedFresh: BriefingItem[]; undated: BriefingItem[]; staleDropped: DroppedItem[] } {
  const datedFresh: BriefingItem[] = [];
  const undated: BriefingItem[] = [];
  const staleDropped: DroppedItem[] = [];

  for (const item of items) {
    const date = item.data_publicacao;
    // Sem data ou formato inesperado → balde "undated" (preenchimento).
    if (!date || typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      undated.push(item);
      continue;
    }
    // Comparação ISO string funciona porque YYYY-MM-DD ordena corretamente.
    if (date < cutoffISO) {
      staleDropped.push({ item, reason: `antigo (publicado em ${date}, cutoff ${cutoffISO})` });
      continue;
    }
    datedFresh.push(item);
  }

  return { datedFresh, undated, staleDropped };
}

/**
 * Degradação graciosa do frescor. O `cutoffISO` (estrito) é a PREFERÊNCIA; se os
 * itens recentes não chegam a `itemsMin`, reabsorve os descartados que estão na
 * janela de folga (entre `cutoffGraceISO` e `cutoffISO`), mais novos primeiro, até
 * o mínimo. Evita email vazio em dia magro sem afrouxar o frescor em dia cheio.
 * Quando `cutoffGraceISO == cutoffISO` (cadências espaçadas) ou já há itens
 * suficientes, não reabsorve nada. Pura: não muta as entradas.
 */
export function reabsorbFromGrace(
  datedFresh: BriefingItem[],
  staleDropped: DroppedItem[],
  opts: { cutoffISO: string; cutoffGraceISO: string; itemsMin: number },
): { datedFresh: BriefingItem[]; trulyStale: DroppedItem[]; reabsorbed: BriefingItem[] } {
  if (datedFresh.length >= opts.itemsMin || opts.cutoffGraceISO >= opts.cutoffISO) {
    return { datedFresh, trulyStale: staleDropped, reabsorbed: [] };
  }
  const reabsorbivel = staleDropped
    .filter((d) => d.item.data_publicacao >= opts.cutoffGraceISO)
    .sort((a, b) => b.item.data_publicacao.localeCompare(a.item.data_publicacao));
  const reabsorbed = reabsorbivel.slice(0, opts.itemsMin - datedFresh.length).map((d) => d.item);
  const set = new Set(reabsorbed);
  return {
    datedFresh: [...datedFresh, ...reabsorbed],
    trulyStale: staleDropped.filter((d) => !set.has(d.item)),
    reabsorbed,
  };
}

/**
 * Ordena itens do mais novo pro mais antigo (preferência por recência).
 * `data_publicacao` é YYYY-MM-DD → comparação lexicográfica = cronológica.
 * Pura/determinística: itens sem data ou malformados afundam pro fim (string
 * vazia/inválida perde no localeCompare). Não muta a entrada.
 */
export function sortByRecencyDesc<T extends { data_publicacao: string }>(itens: T[]): T[] {
  return [...itens].sort((a, b) =>
    (b.data_publicacao ?? '').localeCompare(a.data_publicacao ?? ''),
  );
}

/**
 * Ordena os itens pra exibição: principais primeiro (relevância Alta/Média),
 * preenchimento-por-área (relevância "Baixa") POR ÚLTIMO — cada grupo ordenado
 * por recência. O preenchimento entra só quando faltam itens dos tópicos pra
 * chegar ao mínimo (são da área ampla do usuário, coerentes mas secundários).
 */
export function sortForDisplay(itens: BriefingItem[]): BriefingItem[] {
  const main = sortByRecencyDesc(itens.filter((i) => i.relevancia !== 'Baixa'));
  const fill = sortByRecencyDesc(itens.filter((i) => i.relevancia === 'Baixa'));
  return [...main, ...fill];
}

// --- Estrutura da edição (fase 1): destaques + rápidas ----------------------

/** Limpa um campo de texto vindo do LLM: só string, sem URL/link, sem markdown
 *  de ênfase/título (a estrutura vem dos campos, não de símbolos). */
function cleanText(v: unknown): string {
  if (typeof v !== 'string') return '';
  return sanitizeCorpo(v)
    // "… Link: https://…" no meio da linha: a URL some no sanitize, sobra o rótulo
    .replace(/\s*\b(link|url|fonte)\s*:\s*$/i, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .trim();
}

/** Versão corrida de um destaque (compat: preview, meta da página de share, dedup). */
export function destaqueToCorpo(item: Pick<BriefingItem, 'subtitulo' | 'paragrafos' | 'topicos' | 'fechamento'>): string {
  return [
    item.subtitulo,
    ...(item.paragrafos ?? []),
    ...(item.topicos ?? []).map((t) => `${t.rotulo}: ${t.texto}`),
    item.fechamento,
  ]
    .filter((x): x is string => Boolean(x && x.trim()))
    .join('\n\n');
}

/** Converte qualquer item em rápida: 1 texto curto, sem os campos de destaque. */
function toRapida(item: BriefingItem): BriefingItem {
  const { secao: _s, subtitulo, paragrafos, topicos: _t, fechamento: _f, formato: _fm, corpo, ...base } = item;
  const texto = (item.formato === 'destaque' ? subtitulo || paragrafos?.[0] : corpo) || subtitulo || paragrafos?.[0] || corpo || '';
  return { ...base, formato: 'rapida', corpo: texto };
}

/**
 * Valida a estrutura que o LLM devolveu pra um item e limpa os textos.
 * - Destaque exige parágrafos E texto real da matéria (`hasFullText`); sem isso
 *   é rebaixado pra rápida — esticar um trecho curto é como nasce fato inventado.
 * - Formato ausente/desconhecido: com parágrafos → destaque; senão → rápida.
 * - Tópicos: até 5, rótulo sem dois-pontos, descarta os vazios.
 */
export function normalizeItemStructure(item: BriefingItem, hasFullText: boolean): BriefingItem {
  const paragrafos = Array.isArray(item.paragrafos) ? item.paragrafos.map(cleanText).filter(Boolean) : [];
  const topicos = Array.isArray(item.topicos)
    ? item.topicos
        .map((t) => ({ rotulo: cleanText(t?.rotulo).replace(/\s*:\s*$/, ''), texto: cleanText(t?.texto) }))
        .filter((t) => t.rotulo && t.texto)
        .slice(0, 5)
    : [];
  const subtitulo = cleanText(item.subtitulo);
  const fechamento = cleanText(item.fechamento);
  const secao = cleanText(item.secao).slice(0, 30);
  const corpo = cleanText(item.corpo);

  const wantsDestaque = item.formato === 'destaque' || (item.formato !== 'rapida' && paragrafos.length > 0);
  if (wantsDestaque && hasFullText && paragrafos.length > 0) {
    const { secao: _s, subtitulo: _st, paragrafos: _p, topicos: _t, fechamento: _f, formato: _fm, corpo: _c, ...base } = item;
    const destaque: BriefingItem = {
      ...base,
      formato: 'destaque',
      ...(secao ? { secao } : {}),
      ...(subtitulo ? { subtitulo } : {}),
      paragrafos,
      topicos,
      ...(fechamento ? { fechamento } : {}),
      corpo: '',
    };
    destaque.corpo = destaqueToCorpo(destaque);
    return destaque;
  }
  return toRapida({ ...item, formato: wantsDestaque ? 'destaque' : 'rapida', subtitulo, paragrafos, corpo });
}

/** Mantém no máximo `max` destaques (na ordem do LLM = importância); o
 *  excedente vira rápida. */
export function capDestaques(itens: BriefingItem[], max: number): BriefingItem[] {
  let n = 0;
  return itens.map((it) => {
    if (it.formato !== 'destaque') return it;
    n++;
    return n <= max ? it : toRapida(it);
  });
}

/** Destaques primeiro, depois o resto; ordem estável dentro de cada grupo. */
export function orderForEdition(itens: BriefingItem[]): BriefingItem[] {
  return [...itens.filter((i) => i.formato === 'destaque'), ...itens.filter((i) => i.formato !== 'destaque')];
}

/**
 * Remove qualquer URL/link do corpo. O link é renderizado pelo template num
 * botão separado — o LLM às vezes ainda anexa "Link: https://..." ou a URL solta
 * no fim do texto (apesar da regra no prompt). Trava à prova de LLM: tira linhas
 * rótulo (Link:/URL:/Fonte: http…) + URLs cruas, e limpa as quebras sobrando.
 */
export function sanitizeCorpo(corpo: string): string {
  if (!corpo) return '';
  return corpo
    .replace(/^\s*(link|url|fonte(\s+original)?)\s*:\s*https?:\/\/\S+\s*$/gim, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/^\s*(link|url|fonte)\s*:\s*$/gim, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Monta o email a partir do briefing. NÃO chama LLM — o conteúdo (assunto, intro,
 * corpos na voz final) já veio do generateBriefing. Aqui só renderizamos o
 * template HTML em código (instantâneo, consistente).
 */
export async function generateEmail(
  profile: Profile,
  briefing: Briefing,
  briefingId?: string | null,
): Promise<{ email: EmailOutput; meta: PipelineMeta }> {
  const locale = normalizeLocale(profile.idioma);
  const html = renderEmailHtml(briefing, locale, { briefingId });
  const assuntoFallback = { pt: 'Seu resumo de hoje', en: 'Your briefing today', es: 'Tu resumen de hoy' }[locale];
  const assunto = briefing.assunto?.trim() || assuntoFallback;
  return {
    email: { assunto, html },
    meta: {
      provider: 'template',
      model: '-',
      elapsedSeconds: 0,
      usage: emptyUsage(),
      cost: calculateCost('', emptyUsage()),
    },
  };
}
