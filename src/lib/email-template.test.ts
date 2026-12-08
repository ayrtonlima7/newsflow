import { describe, it, expect } from 'vitest';
import { formatItemDate, renderEmailHtml } from './email-template';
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

  it('theme:dark usa fundo slate-900 e card slate-800', () => {
    const html = renderEmailHtml(base, 'pt', { theme: 'dark' });
    expect(html).toContain('background:#0F172A');
    expect(html).toContain('#1E293B');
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
