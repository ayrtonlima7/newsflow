import { describe, it, expect } from 'vitest';
import { normalizeFrequencia, normalizeContexto, ignorarPresetChips, ignorarPresetSlug, hasIgnorarPreset, normalizeEstilo, isEstiloSlug, estiloOptions } from './onboarding-options';

describe('normalizeFrequencia', () => {
  it('aceita os slugs canônicos', () => {
    expect(normalizeFrequencia('daily')).toBe('daily');
    expect(normalizeFrequencia('every3days')).toBe('every3days');
    expect(normalizeFrequencia('weekly')).toBe('weekly');
  });
  it('tolera rótulos PT legados', () => {
    expect(normalizeFrequencia('Todo dia')).toBe('daily');
    expect(normalizeFrequencia('A cada 3 dias')).toBe('every3days');
    expect(normalizeFrequencia('Uma vez por semana')).toBe('weekly');
  });
  it('tolera palavras-chave EN/ES', () => {
    expect(normalizeFrequencia('Once a week')).toBe('weekly');
    expect(normalizeFrequencia('Una vez por semana')).toBe('weekly');
  });
  it('cai em daily quando vazio ou desconhecido', () => {
    expect(normalizeFrequencia('')).toBe('daily');
    expect(normalizeFrequencia(null)).toBe('daily');
    expect(normalizeFrequencia('qualquer coisa')).toBe('daily');
  });
});

describe('normalizeContexto', () => {
  it('aceita slug, rótulo PT legado e rótulo traduzido', () => {
    expect(normalizeContexto('profession')).toBe('profession');
    expect(normalizeContexto('Profissão')).toBe('profession');
    expect(normalizeContexto('Hobby ou paixão')).toBe('hobby');
    expect(normalizeContexto('General curiosity')).toBe('curiosity');
    expect(normalizeContexto('Estudio')).toBe('study');
  });
  it('retorna null pra vazio ou desconhecido', () => {
    expect(normalizeContexto('')).toBeNull();
    expect(normalizeContexto(null)).toBeNull();
    expect(normalizeContexto('xyz')).toBeNull();
  });
});

describe('ignorar — opções prontas', () => {
  it('chips saem no idioma pedido', () => {
    expect(ignorarPresetChips('pt')).toContain('Notícias internacionais');
    expect(ignorarPresetChips('en')).toContain('International news');
  });

  it('reconhece a opção pronta em qualquer idioma, sem diferenciar caixa/espaço', () => {
    expect(ignorarPresetSlug('Notícias internacionais')).toBe('international');
    expect(ignorarPresetSlug('  noticias internacionales ')).toBe('international');
    expect(ignorarPresetSlug('Opinion & controversy')).toBe('opinion');
  });

  it('texto livre não é opção pronta', () => {
    expect(ignorarPresetSlug('BBB')).toBeNull();
    expect(ignorarPresetSlug('')).toBeNull();
  });

  it('hasIgnorarPreset olha a lista toda', () => {
    expect(hasIgnorarPreset(['BBB', 'International news'], 'international')).toBe(true);
    expect(hasIgnorarPreset(['BBB'], 'international')).toBe(false);
    expect(hasIgnorarPreset(undefined, 'international')).toBe(false);
  });
});

describe('estilo de leitura (completo × resumo)', () => {
  it('padrão é completo: null, vazio e valor desconhecido viram completo', () => {
    expect(normalizeEstilo(null)).toBe('completo');
    expect(normalizeEstilo(undefined)).toBe('completo');
    expect(normalizeEstilo('')).toBe('completo');
    expect(normalizeEstilo('qualquer')).toBe('completo');
  });
  it('reconhece o slug e o rótulo em qualquer idioma', () => {
    expect(normalizeEstilo('resumo')).toBe('resumo');
    expect(normalizeEstilo('Só o resumo')).toBe('resumo');
    expect(normalizeEstilo('Just the summary')).toBe('resumo');
    expect(normalizeEstilo('Noticia completa')).toBe('completo');
  });
  it('validação das actions aceita só slug', () => {
    expect(isEstiloSlug('completo')).toBe(true);
    expect(isEstiloSlug('resumo')).toBe(true);
    expect(isEstiloSlug('Só o resumo')).toBe(false);
    expect(isEstiloSlug(undefined)).toBe(false);
  });
  it('opções com valor = slug e rótulo traduzido nos 3 idiomas', () => {
    for (const loc of ['pt', 'en', 'es'] as const) {
      const opts = estiloOptions(loc);
      expect(opts.map((o) => o.value)).toEqual(['completo', 'resumo']);
      expect(opts.every((o) => o.label.length > 0)).toBe(true);
    }
  });
});
