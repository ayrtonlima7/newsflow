import { describe, it, expect } from 'vitest';
import {
  filterByFreshness, dedupeItems, sortByRecencyDesc, sanitizeCorpo, sortForDisplay, reabsorbFromGrace, normalizeTitleForDedup,
  ignoreTermsFromProfile, filterIgnoredResults, brazilianDomainAllowlist, isAllowedHost, filterInternationalSources,
  normalizeItemStructure, capDestaques, orderForEdition, destaqueToCorpo,
} from './pipeline';
import type { BriefingItem } from './types';

function item(titulo: string, data_publicacao: string): BriefingItem {
  return {
    titulo,
    fonte: 'fonte',
    url: `https://ex.com/${titulo}`,
    data_publicacao,
    relevancia: 'Alta',
    corpo: 'corpo',
  };
}

describe('filterByFreshness', () => {
  const cutoff = '2026-06-08';

  it('separa datado-fresco, sem-data e stale', () => {
    const itens = [
      item('fresco', '2026-06-10'),
      item('no-limite', '2026-06-08'), // == cutoff → mantém (não é < cutoff)
      item('antigo', '2026-06-01'),
      item('sem-data', ''),
      item('data-ruim', 'ontem'),
    ];
    const r = filterByFreshness(itens, cutoff);
    expect(r.datedFresh.map((i) => i.titulo)).toEqual(['fresco', 'no-limite']);
    expect(r.undated.map((i) => i.titulo)).toEqual(['sem-data', 'data-ruim']);
    expect(r.staleDropped.map((d) => d.item.titulo)).toEqual(['antigo']);
  });

  it('item sem data nunca vira stale (vai pra undated)', () => {
    const r = filterByFreshness([item('x', '')], cutoff);
    expect(r.staleDropped).toHaveLength(0);
    expect(r.undated).toHaveLength(1);
  });
});

describe('sortByRecencyDesc', () => {
  it('ordena do mais novo pro mais antigo', () => {
    const out = sortByRecencyDesc([
      item('antigo', '2026-06-01'),
      item('novo', '2026-06-18'),
      item('meio', '2026-06-10'),
    ]);
    expect(out.map((i) => i.titulo)).toEqual(['novo', 'meio', 'antigo']);
  });

  it('afunda itens sem data pro fim', () => {
    const out = sortByRecencyDesc([
      item('sem-data', ''),
      item('datado', '2026-06-15'),
    ]);
    expect(out.map((i) => i.titulo)).toEqual(['datado', 'sem-data']);
  });

  it('não muta a entrada', () => {
    const entrada = [item('a', '2026-06-01'), item('b', '2026-06-18')];
    const copia = [...entrada];
    sortByRecencyDesc(entrada);
    expect(entrada.map((i) => i.titulo)).toEqual(copia.map((i) => i.titulo));
  });
});

describe('reabsorbFromGrace', () => {
  const drop = (titulo: string, data: string) => ({
    item: { titulo, fonte: 'f', url: `https://ex.com/${titulo}`, data_publicacao: data, relevancia: 'Alta' as const, corpo: 'c' },
    reason: 'antigo',
  });
  // diário: estrito=ontem (06-18), folga até 06-15
  const opts = { cutoffISO: '2026-06-18', cutoffGraceISO: '2026-06-15', itemsMin: 3 };

  it('reabsorve da folga (mais novo primeiro) quando faltam recentes', () => {
    const datedFresh = [item('hoje', '2026-06-19')]; // só 1 recente, min 3
    const stale = [drop('d16', '2026-06-16'), drop('d17', '2026-06-17'), drop('d13', '2026-06-13')];
    const r = reabsorbFromGrace(datedFresh, stale, opts);
    // precisa de +2; pega 06-17 e 06-16 (na folga, mais novos); 06-13 fica stale
    expect(r.datedFresh.map((i) => i.titulo)).toEqual(['hoje', 'd17', 'd16']);
    expect(r.trulyStale.map((d) => d.item.titulo)).toEqual(['d13']);
    expect(r.reabsorbed).toHaveLength(2);
  });

  it('não reabsorve se já há itens suficientes', () => {
    const datedFresh = [item('a', '2026-06-19'), item('b', '2026-06-18'), item('c', '2026-06-18')];
    const r = reabsorbFromGrace(datedFresh, [drop('d16', '2026-06-16')], opts);
    expect(r.reabsorbed).toHaveLength(0);
    expect(r.trulyStale).toHaveLength(1);
  });

  it('não reabsorve quando folga == estrito (cadência espaçada)', () => {
    const r = reabsorbFromGrace([], [drop('d', '2026-06-16')], { cutoffISO: '2026-06-15', cutoffGraceISO: '2026-06-15', itemsMin: 5 });
    expect(r.reabsorbed).toHaveLength(0);
  });
});

describe('sortForDisplay', () => {
  const it2 = (titulo: string, data: string, rel: 'Alta' | 'Média' | 'Baixa'): BriefingItem => ({
    titulo, fonte: 'f', url: `https://ex.com/${titulo}`, data_publicacao: data, relevancia: rel, corpo: 'c',
  });
  it('põe preenchimento (Baixa) por último, mesmo se for mais recente', () => {
    const out = sortForDisplay([
      it2('fill-novo', '2026-06-19', 'Baixa'),
      it2('principal-velho', '2026-06-10', 'Alta'),
      it2('principal-novo', '2026-06-18', 'Média'),
    ]);
    expect(out.map((i) => i.titulo)).toEqual(['principal-novo', 'principal-velho', 'fill-novo']);
  });
  it('sem itens Baixa, é só recência', () => {
    const out = sortForDisplay([it2('a', '2026-06-10', 'Alta'), it2('b', '2026-06-18', 'Média')]);
    expect(out.map((i) => i.titulo)).toEqual(['b', 'a']);
  });
});

describe('normalizeTitleForDedup', () => {
  it('iguala títulos com acento/pontuação/caixa diferentes (base do dedup cross-edição)', () => {
    expect(normalizeTitleForDedup('Inteligência Artificial: o futuro!'))
      .toBe(normalizeTitleForDedup('inteligencia artificial o futuro'));
  });
  it('mantém títulos diferentes distintos', () => {
    expect(normalizeTitleForDedup('Flamengo vence'))
      .not.toBe(normalizeTitleForDedup('Vasco perde'));
  });
});

describe('sanitizeCorpo', () => {
  it('remove linha "Link: <url>" no fim do corpo', () => {
    const out = sanitizeCorpo('Texto do corpo aqui.\nLink: https://ex.com/artigo');
    expect(out).toBe('Texto do corpo aqui.');
  });

  it('remove URL solta e rótulo Fonte: http', () => {
    expect(sanitizeCorpo('Fato relevante.\n\nFonte: https://g1.globo.com/x')).toBe('Fato relevante.');
    expect(sanitizeCorpo('Veja em https://ex.com agora')).toBe('Veja em  agora');
  });

  it('não mexe em corpo sem URL', () => {
    const c = 'Um corpo denso, com números (R$ 3,5 mi) e sem links.';
    expect(sanitizeCorpo(c)).toBe(c);
  });

  it('lida com vazio', () => {
    expect(sanitizeCorpo('')).toBe('');
  });
});

describe('dedupeItems', () => {
  const it_ = (url: string, titulo: string) => ({ url, titulo });

  it('remove URL idêntica (o bug do artigo repetido), mantém a 1ª', () => {
    const out = dedupeItems([
      it_('https://a.com/x', 'A'),
      it_('https://b.com/y', 'B'),
      it_('https://a.com/x', 'A'),
    ]);
    expect(out.map((i) => i.titulo)).toEqual(['A', 'B']);
  });

  it('trata barra final e caixa como mesma URL', () => {
    const out = dedupeItems([
      it_('https://Ex.com/Post/', 'T1'),
      it_('https://ex.com/post', 'T2'),
    ]);
    expect(out).toHaveLength(1);
  });

  it('remove título quase-idêntico (mesma notícia, fontes diferentes)', () => {
    const out = dedupeItems([
      it_('https://folha.com/a', 'Reforma tributária: o que muda'),
      it_('https://g1.com/b', 'reforma  TRIBUTÁRIA, o que muda!'),
    ]);
    expect(out).toHaveLength(1);
  });

  it('mantém itens genuinamente distintos', () => {
    const out = dedupeItems([
      it_('https://a.com/1', 'Notícia um'),
      it_('https://a.com/2', 'Notícia dois'),
    ]);
    expect(out).toHaveLength(2);
  });
});

describe('ignoreTermsFromProfile', () => {
  it('pega só o texto livre — opções prontas (em qualquer idioma) ficam de fora', () => {
    expect(
      ignoreTermsFromProfile(['Conteúdo muito básico', 'International news', 'BBB', 'Política']),
    ).toEqual(['bbb', 'politica']);
  });

  it('quebra em vírgula/ponto-e-vírgula, normaliza e tira duplicata', () => {
    expect(ignoreTermsFromProfile(['Cripto, apostas; CRIPTO'])).toEqual(['cripto', 'apostas']);
  });

  it('descarta termo curto demais e frase longa (descrição, não assunto)', () => {
    expect(ignoreTermsFromProfile(['TI', 'conteúdo raso de coach motivacional', 'Copa do Mundo'])).toEqual([
      'copa do mundo',
    ]);
  });

  it('pula termo contido num tópico/tema do próprio usuário (contraditório → fica com a IA)', () => {
    expect(ignoreTermsFromProfile(['política', 'BBB'], ['Política monetária', 'Tecnologia'])).toEqual(['bbb']);
  });

  it('vazio/undefined → nenhum termo', () => {
    expect(ignoreTermsFromProfile(undefined)).toEqual([]);
    expect(ignoreTermsFromProfile(['', '  '])).toEqual([]);
  });
});

describe('filterIgnoredResults', () => {
  const r = (title: string) => ({ title });

  it('remove título que contém o termo como palavra inteira, ignorando acento/caixa', () => {
    const { kept, removed } = filterIgnoredResults(
      [r('Eleição: POLÍTICA fiscal em debate'), r('Nova IA da Google'), r('Bets e apostas esportivas')],
      ['politica', 'apostas'],
    );
    expect(kept.map((x) => x.title)).toEqual(['Nova IA da Google']);
    expect(removed).toBe(2);
  });

  it('não derruba palavra que só CONTÉM o termo (cripto ≠ criptografia)', () => {
    const { kept } = filterIgnoredResults([r('Criptografia pós-quântica chega ao Chrome')], ['cripto']);
    expect(kept).toHaveLength(1);
  });

  it('casa termo de várias palavras', () => {
    const { removed } = filterIgnoredResults([r('Ingressos da Copa do Mundo esgotam')], ['copa do mundo']);
    expect(removed).toBe(1);
  });

  it('sem termos → devolve tudo', () => {
    const list = [r('a'), r('b')];
    expect(filterIgnoredResults(list, [])).toEqual({ kept: list, removed: 0 });
  });
});

describe('brazilianDomainAllowlist / isAllowedHost', () => {
  it('inclui veículos BR e exclui os estrangeiros/lusófonos da lista estática', () => {
    const allow = brazilianDomainAllowlist(undefined);
    expect(allow).toContain('g1.globo.com');
    expect(allow).toContain('exame.com');
    expect(allow).not.toContain('publico.pt');
    expect(allow).not.toContain('bbc.com/portuguese');
  });

  it('aproveita derivados do perfil, menos os de fora', () => {
    const allow = brazilianDomainAllowlist(['novosite.com.br', 'observador.pt', 'dw.com/pt-br', 'jornal.co.ao']);
    expect(allow).toContain('novosite.com.br');
    expect(allow).not.toContain('observador.pt');
    expect(allow).not.toContain('dw.com/pt-br');
    expect(allow).not.toContain('jornal.co.ao');
  });

  it('casa por sufixo de host e tira www', () => {
    const allow = ['globo.com', 'exame.com'];
    expect(isAllowedHost('https://g1.globo.com/tec/x.html', allow)).toBe(true);
    expect(isAllowedHost('https://www.exame.com/x', allow)).toBe(true);
    expect(isAllowedHost('https://naoexame.com/x', allow)).toBe(false);
    expect(isAllowedHost('https://www.reuters.com/x', allow)).toBe(false);
  });

  it('qualquer .br passa mesmo fora da lista (regional, governo)', () => {
    expect(isAllowedHost('https://www.correiobraziliense.com.br/x', [])).toBe(true);
    expect(isAllowedHost('https://agenciagov.ebc.gov.br/x', [])).toBe(true);
  });

  it('veículo estrangeiro conhecido cai mesmo sendo .br ou estando na lista', () => {
    expect(isAllowedHost('https://sputniknewsbrasil.com.br/x', [])).toBe(false);
    expect(isAllowedHost('https://www.publico.pt/x', ['publico.pt'])).toBe(false);
  });

  it('entrada da lista com www também casa', () => {
    expect(isAllowedHost('https://exame.com/x', ['www.exame.com'])).toBe(true);
  });

  it('redirect do Google News ou URL inválida → null (não dá pra saber)', () => {
    expect(isAllowedHost('https://news.google.com/rss/articles/abc', ['g1.globo.com'])).toBeNull();
    expect(isAllowedHost('nao-e-url', ['g1.globo.com'])).toBeNull();
  });
});

describe('filterInternationalSources', () => {
  const allow = ['g1.globo.com', 'exame.com'];
  const u = (url: string) => ({ url });

  it('remove veículo estrangeiro e mantém BR + origem desconhecida', () => {
    const res = filterInternationalSources(
      [u('https://g1.globo.com/a'), u('https://www.reuters.com/b'), u('https://news.google.com/rss/c'), u('https://exame.com/d')],
      allow,
      2,
    );
    expect(res.applied).toBe(true);
    expect(res.removed).toBe(1);
    expect(res.kept.map((x) => x.url)).toEqual(['https://g1.globo.com/a', 'https://news.google.com/rss/c', 'https://exame.com/d']);
  });

  it('é SUAVE: não aplica se sobrariam menos que o mínimo', () => {
    const list = [u('https://g1.globo.com/a'), u('https://www.reuters.com/b'), u('https://www.nytimes.com/c')];
    const res = filterInternationalSources(list, allow, 2);
    expect(res.applied).toBe(false);
    expect(res.kept).toBe(list);
    expect(res.foreign).toBe(2);
  });

  it('nada estrangeiro → não aplica, nada removido', () => {
    const res = filterInternationalSources([u('https://g1.globo.com/a')], allow, 1);
    expect(res).toMatchObject({ applied: false, removed: 0, foreign: 0 });
  });
});

describe('estrutura da edição (destaques + rápidas)', () => {
  const baseItem = (extra: Partial<BriefingItem>): BriefingItem => ({
    titulo: 'T',
    fonte: 'F',
    url: 'https://ex.com/t',
    data_publicacao: '2026-12-08',
    relevancia: 'Alta',
    corpo: '',
    ...extra,
  });

  it('destaque com texto real fica destaque, limpo, e ganha corpo corrido', () => {
    const out = normalizeItemStructure(
      baseItem({
        formato: 'destaque',
        secao: 'Agentes',
        subtitulo: 'A Meta lançou o Muse no Brasil.',
        paragrafos: ['Abertura **forte**.', 'Contexto. Link: https://x.com/a', '  '],
        topicos: [{ rotulo: 'Quanto:', texto: 'Grátis.' }, { rotulo: '', texto: 'sem rótulo' }],
        fechamento: 'Muda o jogo.',
      }),
      true,
    );
    expect(out.formato).toBe('destaque');
    expect(out.paragrafos).toEqual(['Abertura forte.', 'Contexto.']);
    expect(out.topicos).toEqual([{ rotulo: 'Quanto', texto: 'Grátis.' }]);
    expect(out.corpo).toBe('A Meta lançou o Muse no Brasil.\n\nAbertura forte.\n\nContexto.\n\nQuanto: Grátis.\n\nMuda o jogo.');
  });

  it('destaque SEM texto real da matéria é rebaixado pra rápida (não estica trecho)', () => {
    const out = normalizeItemStructure(
      baseItem({ formato: 'destaque', subtitulo: 'Fato em uma linha.', paragrafos: ['P1', 'P2'], fechamento: 'X' }),
      false,
    );
    expect(out.formato).toBe('rapida');
    expect(out.corpo).toBe('Fato em uma linha.');
    expect(out.paragrafos).toBeUndefined();
    expect(out.fechamento).toBeUndefined();
  });

  it('rápida mantém só o corpo; formato ausente sem parágrafos vira rápida', () => {
    expect(normalizeItemStructure(baseItem({ formato: 'rapida', corpo: 'Fato.', subtitulo: 'x' }), true)).toMatchObject({
      formato: 'rapida',
      corpo: 'Fato.',
    });
    expect(normalizeItemStructure(baseItem({ corpo: 'Só texto.' }), true).formato).toBe('rapida');
  });

  it('formato ausente COM parágrafos e texto real vira destaque', () => {
    expect(normalizeItemStructure(baseItem({ paragrafos: ['P1'] }), true).formato).toBe('destaque');
  });

  it('capDestaques rebaixa o excedente na ordem do LLM', () => {
    const d = (t: string) => baseItem({ titulo: t, formato: 'destaque', subtitulo: `${t} sub`, paragrafos: ['p'] });
    const out = capDestaques([d('a'), d('b'), d('c')], 2);
    expect(out.map((i) => i.formato)).toEqual(['destaque', 'destaque', 'rapida']);
    expect(out[2].corpo).toBe('c sub');
  });

  it('modo resumo (teto 0): todo destaque que a IA mandar vira rápida', () => {
    const d = (t: string) => baseItem({ titulo: t, formato: 'destaque', subtitulo: `${t} sub`, paragrafos: ['p'] });
    const out = capDestaques([d('a'), d('b')], 0);
    expect(out.map((i) => i.formato)).toEqual(['rapida', 'rapida']);
    expect(out.every((i) => i.corpo)).toBe(true);
    // e o pipeline passa hasFullText=false no resumo: destaque já nasce rápida
    expect(normalizeItemStructure(d('c'), false).formato).toBe('rapida');
  });

  it('orderForEdition põe destaques no topo, estável', () => {
    const r = (t: string) => baseItem({ titulo: t, formato: 'rapida', corpo: t });
    const d = (t: string) => baseItem({ titulo: t, formato: 'destaque', paragrafos: ['p'] });
    expect(orderForEdition([r('r1'), d('d1'), r('r2'), d('d2')]).map((i) => i.titulo)).toEqual(['d1', 'd2', 'r1', 'r2']);
  });

  it('destaqueToCorpo ignora partes vazias', () => {
    expect(destaqueToCorpo({ paragrafos: ['A', 'B'] })).toBe('A\n\nB');
  });
});
