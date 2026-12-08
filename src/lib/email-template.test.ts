import { describe, it, expect } from 'vitest';
import { formatItemDate, renderEmailHtml, contrastRatio, THEMES } from './email-template';
import type { Briefing } from './types';

describe('formatItemDate', () => {
  it('formata por idioma (UTC, sem deslocar o dia)', () => {
    // formato exato varia com a versão do ICU; checa dia/mês/ano presentes.
    for (const loc of ['pt', 'en', 'es'] as const) {
      const out = formatItemDate('2026-06-12', loc);
      expect(out).toContain('12');
      expect(out).toContain('2026');
      expect(out.toLowerCase()).toContain('jun');
    }
  });

  it('retorna vazio pra data ausente/inválida', () => {
    expect(formatItemDate(undefined, 'pt')).toBe('');
    expect(formatItemDate('', 'pt')).toBe('');
    expect(formatItemDate('ontem', 'pt')).toBe('');
    expect(formatItemDate('2026-13-40', 'pt')).toBe('');
  });
});

describe('renderEmailHtml — data', () => {
  const base: Briefing = {
    data_referencia: '2026-06-12',
    assunto: 'Assunto',
    intro: 'Oi',
    itens: [],
  };

  it('exibe a data ao lado da fonte quando válida', () => {
    const html = renderEmailHtml(
      { ...base, itens: [{ titulo: 'T', fonte: 'g1', url: 'https://g1.com', data_publicacao: '2026-06-10', relevancia: 'Alta', corpo: 'c' }] },
      'pt',
    );
    expect(html).toContain('g1');
    expect(html).toMatch(/10 de jun/);
    expect(html).toContain('&middot;');
  });

  it('mostra só a fonte quando a data é inválida (sem "Invalid Date")', () => {
    const html = renderEmailHtml(
      { ...base, itens: [{ titulo: 'T', fonte: 'g1', url: 'https://g1.com', data_publicacao: '', relevancia: 'Alta', corpo: 'c' }] },
      'pt',
    );
    expect(html).toContain('g1');
    expect(html).not.toContain('Invalid Date');
    expect(html).not.toContain('&middot;');
  });
});

describe('renderEmailHtml — tema', () => {
  const base: Briefing = { data_referencia: '2026-06-12', assunto: 'A', intro: 'Oi', itens: [] };

  it('light é o default (fundo slate-50)', () => {
    const html = renderEmailHtml(base, 'pt');
    expect(html).toContain('background:#F8FAFC');
    expect(html).not.toContain('background:#0F172A');
  });

  it('theme:dark usa fundo e card azul-marinho', () => {
    const html = renderEmailHtml(base, 'pt', { theme: 'dark' });
    expect(html).toContain(`background:${THEMES.dark.bodyBg}`);
    expect(html).toContain(`background:${THEMES.dark.cardBg}`);
  });

  it('os dois temas mantêm o header de marca (gradiente indigo + wordmark)', () => {
    for (const theme of ['light', 'dark'] as const) {
      const html = renderEmailHtml(base, 'pt', { theme });
      expect(html).toContain('linear-gradient(135deg,#312E81,#4F46E5)');
      expect(html).toContain('NewsFlow');
    }
  });
});

describe('renderEmailHtml — destaques + rápidas (fase 1)', () => {
  const briefing: Briefing = {
    data_referencia: '2026-12-08',
    assunto: 'Assunto',
    intro: 'Oi',
    itens: [
      {
        titulo: 'Muse chega ao Brasil',
        fonte: 'G1',
        url: 'https://g1.globo.com/a',
        data_publicacao: '2026-12-08',
        relevancia: 'Alta',
        formato: 'destaque',
        secao: 'Agentes',
        subtitulo: 'Agente da Meta bateu 5 milhões de downloads em 22 dias.',
        paragrafos: ['Primeiro <parágrafo>.', 'Segundo parágrafo.'],
        topicos: [{ rotulo: 'Quanto', texto: 'Grátis.' }],
        fechamento: 'Agente pessoal virou produto de massa.',
        corpo: 'x',
      },
      {
        titulo: 'Amazon lança Ergo',
        fonte: 'Exame',
        url: 'https://exame.com/b',
        data_publicacao: '2026-12-07',
        relevancia: 'Média',
        formato: 'rapida',
        corpo: 'Primeiro modelo aberto da Amazon, a US$ 1 por milhão de tokens.',
      },
    ],
  };

  it('renderiza as partes do destaque, escapando o texto', () => {
    const html = renderEmailHtml(briefing, 'pt');
    expect(html).toContain('Agentes');
    expect(html).toContain('Agente da Meta bateu 5 milhões de downloads em 22 dias.');
    expect(html).toContain('Primeiro &lt;parágrafo&gt;.');
    expect(html).toContain('Quanto:</strong> Grátis.');
    expect(html).toContain('Por que importa');
    expect(html).toContain('Agente pessoal virou produto de massa.');
  });

  it('agrupa as rápidas num bloco próprio, depois dos destaques', () => {
    const html = renderEmailHtml(briefing, 'pt');
    const iDestaque = html.indexOf('Muse chega ao Brasil');
    const iBloco = html.indexOf('Rápidas');
    const iRapida = html.indexOf('Amazon lança Ergo');
    expect(iDestaque).toBeGreaterThan(-1);
    expect(iBloco).toBeGreaterThan(iDestaque);
    expect(iRapida).toBeGreaterThan(iBloco);
    expect(html).toContain('Primeiro modelo aberto da Amazon');
  });

  it('link de compartilhamento usa o índice do array original', () => {
    const html = renderEmailHtml(briefing, 'pt', { briefingId: 'b1' });
    expect(html).toContain('/n/b1/0?');
  });

  it('sem rápidas, não renderiza o bloco; i18n do rótulo', () => {
    const soDestaque = { ...briefing, itens: [briefing.itens[0]] };
    expect(renderEmailHtml(soDestaque, 'pt')).not.toContain('Rápidas');
    expect(renderEmailHtml(briefing, 'en')).toContain('Quick hits');
    expect(renderEmailHtml(briefing, 'es')).toContain('Breves');
  });

  it('item legado (sem formato) continua no layout de bloco único', () => {
    const legado: Briefing = {
      ...briefing,
      itens: [{ titulo: 'Velho', fonte: 'F', url: 'https://ex.com', data_publicacao: '', relevancia: 'Alta', corpo: 'Linha 1\n\nLinha 2' }],
    };
    const html = renderEmailHtml(legado, 'pt');
    expect(html).toContain('Linha 1</p><p');
    expect(html).not.toContain('Rápidas');
  });
});

describe('edição só de rápidas (modo resumo)', () => {
  it('não mostra o rótulo "Rápidas" solto quando não há destaque', () => {
    const rapida = { titulo: 'R', fonte: 'F', url: 'https://ex.com/r', data_publicacao: '', relevancia: 'Alta' as const, corpo: 'Rap', formato: 'rapida' as const };
    const so = renderEmailHtml({ data_referencia: '2026-12-08', assunto: 'A', intro: 'Oi', itens: [rapida] }, 'pt');
    expect(so).not.toMatch(/>R[áa]pidas</i);
    expect(so).toContain('>Rap<');
    const misto = renderEmailHtml(
      {
        data_referencia: '2026-12-08', assunto: 'A', intro: 'Oi',
        itens: [{ ...rapida, titulo: 'D', formato: 'destaque', paragrafos: ['p'] }, rapida],
      },
      'pt',
    );
    expect(misto).toMatch(/>R[áa]pidas</i);
  });
});

describe('foto do destaque (fase 3)', () => {
  const destaque = {
    titulo: 'Título "X"', fonte: 'CNN Brasil', url: 'https://ex.com/d', data_publicacao: '', relevancia: 'Alta' as const,
    corpo: 'c', formato: 'destaque' as const, paragrafos: ['Par'],
  };
  it('mostra a foto com largura fixa, link pra matéria e crédito do veículo', () => {
    const html = renderEmailHtml(
      { data_referencia: '2026-12-08', itens: [{ ...destaque, imagem_url: 'https://cdn.ex.com/f.jpg?w=1&h=2' }] },
      'pt',
    );
    expect(html).toContain('<img src="https://cdn.ex.com/f.jpg?w=1&amp;h=2" width="544" alt="Título &quot;X&quot;"');
    expect(html).toMatch(/<a href="https:\/\/ex.com\/d"[^>]*>\s*<img/);
    expect(html).toContain('Foto: CNN Brasil');
    // a foto vem DEPOIS da fonte·data e ANTES dos parágrafos
    expect(html.indexOf('<img')).toBeLessThan(html.indexOf('>Par<'));
  });
  it('sem imagem_url não há <img> nem crédito; crédito traduzido em en', () => {
    const sem = renderEmailHtml({ data_referencia: '2026-12-08', itens: [destaque] }, 'pt');
    expect(sem).not.toContain('<img');
    expect(sem).not.toContain('Foto:');
    const en = renderEmailHtml({ data_referencia: '2026-12-08', itens: [{ ...destaque, imagem_url: 'https://cdn.ex.com/f.jpg' }] }, 'en');
    expect(en).toContain('Photo: CNN Brasil');
  });
});

describe('cores, modo escuro e fonte', () => {
  const base: Briefing = { data_referencia: '2026-12-08', assunto: 'A', intro: 'Oi', itens: [] };

  it('todo texto passa de 4.5:1 (WCAG AA) no fundo onde aparece, nos dois temas', () => {
    for (const c of Object.values(THEMES)) {
      for (const fg of [c.title, c.intro, c.subtitle, c.label, c.body, c.meta, c.link, c.accent, c.helpful]) {
        expect(contrastRatio(fg, c.cardBg)).toBeGreaterThanOrEqual(4.5);
      }
      for (const fg of [c.subtitle, c.accent]) expect(contrastRatio(fg, c.boxBg)).toBeGreaterThanOrEqual(4.5);
      for (const fg of [c.footer, c.link]) expect(contrastRatio(fg, c.bodyBg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('hierarquia de tom: título > subtítulo > parágrafo > fonte·data, nos dois temas', () => {
    for (const c of Object.values(THEMES)) {
      const on = (fg: string) => contrastRatio(fg, c.cardBg);
      expect(on(c.title)).toBeGreaterThan(on(c.subtitle));
      expect(on(c.subtitle)).toBeGreaterThan(on(c.body));
      expect(on(c.body)).toBeGreaterThan(on(c.meta));
      // título e parágrafo precisam se distinguir entre si (não só do fundo)
      expect(contrastRatio(c.title, c.body)).toBeGreaterThanOrEqual(1.5);
      // parágrafo segue confortável pra leitura longa (AAA = 7:1)
      expect(on(c.body)).toBeGreaterThanOrEqual(7);
    }
  });

  it('hierarquia de tamanho/peso: título 26px/800 > subtítulo 18px/500 > parágrafo 16px/400', () => {
    const html = renderEmailHtml(
      {
        ...base,
        itens: [
          {
            titulo: 'T', fonte: 'F', url: 'https://ex.com', data_publicacao: '', relevancia: 'Alta', corpo: 'c',
            formato: 'destaque', subtitulo: 'Sub', paragrafos: ['Par'], topicos: [{ rotulo: 'Rot', texto: 'x' }],
          },
          { titulo: 'R', fonte: 'F', url: 'https://ex.com/r', data_publicacao: '', relevancia: 'Alta', corpo: 'Rap', formato: 'rapida' },
        ],
      },
      'pt',
    );
    expect(html).toMatch(/<h2 style="[^"]*font-size:26px;[^"]*font-weight:800;/);
    expect(html).toMatch(/class="nf-subtitle" style="[^"]*font-size:18px;[^"]*font-weight:500;[^"]*">Sub</);
    expect(html).toMatch(/class="nf-body" style="[^"]*font-size:16px;[^"]*font-weight:400;[^"]*">Par</);
    // rótulo do tópico usa o tom de destaque, não o de título
    expect(html).toContain('class="nf-label"');
    // rápida: título e texto em linhas separadas
    expect(html).toMatch(/class="nf-title"[^>]*>R<\/a>\s*<\/p>\s*<p class="nf-body"[^>]*>Rap<\/p>/);
  });

  it('carrega o modo escuro automático (color-scheme + media query + Outlook)', () => {
    const html = renderEmailHtml(base, 'pt');
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain('@media (prefers-color-scheme: dark)');
    expect(html).toContain(`.nf-title{color:${THEMES.dark.title} !important;}`);
    expect(html).toContain('[data-ogsc] .nf-body');
    expect(html).toContain('class="nf-card"');
  });

  it('celular: card de ponta a ponta (sem moldura externa); tela larga: card flutuante', () => {
    const html = renderEmailHtml(base, 'pt');
    expect(html).toMatch(/class="nf-shell" style="[^"]*padding:0;/);
    expect(html).not.toMatch(/class="nf-card" style="[^"]*border-radius/);
    expect(html).toContain('@media only screen and (min-width:640px)');
    expect(html).toContain('.nf-shell{padding:32px 0 !important;}');
  });

  it('usa Inter com a fonte do sistema de reserva', () => {
    const html = renderEmailHtml(base, 'pt');
    expect(html).toContain('family=Inter');
    expect(html).toContain("font-family:'Inter',-apple-system");
  });

  it('cada parágrafo do texto legado e da intro tem o estilo completo', () => {
    const html = renderEmailHtml(
      {
        ...base,
        intro: 'Linha A\n\nLinha B',
        itens: [{ titulo: 'T', fonte: 'F', url: 'https://ex.com', data_publicacao: '', relevancia: 'Alta', corpo: 'P1\n\nP2' }],
      },
      'pt',
    );
    const pStyled = (txt: string) => new RegExp(`<p class="nf-(body|intro)" style="[^"]*font-size:\\d+px[^"]*">${txt}</p>`);
    for (const txt of ['Linha A', 'Linha B', 'P1', 'P2']) expect(html).toMatch(pStyled(txt));
  });
});
