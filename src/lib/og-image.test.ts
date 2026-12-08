import { describe, it, expect } from 'vitest';
import {
  decodeEntities,
  extractOgImage,
  isLikelyGenericImage,
  acceptImageResponse,
  dropSharedImages,
  MIN_IMAGE_BYTES,
} from './og-image';

const PAGE = 'https://www.exemplo.com.br/2026/12/materia';
const head = (metas: string) => `<html><head><title>x</title>${metas}</head><body>...</body></html>`;

describe('extractOgImage', () => {
  it('lê og:image e decodifica entidades (&amp; do CNN)', () => {
    const html = head(`<meta property="og:image" content="https://cdn.ex.com/foto.webp?w=1200&amp;h=630&amp;crop=1">`);
    expect(extractOgImage(html, PAGE)).toBe('https://cdn.ex.com/foto.webp?w=1200&h=630&crop=1');
  });

  it('aceita atributos em qualquer ordem e aspas simples', () => {
    const html = head(`<meta content='https://cdn.ex.com/a.jpg' property='og:image' />`);
    expect(extractOgImage(html, PAGE)).toBe('https://cdn.ex.com/a.jpg');
  });

  it('prefere og:image:secure_url; cai no twitter:image quando não há og', () => {
    expect(
      extractOgImage(
        head(`<meta property="og:image" content="https://cdn.ex.com/a.jpg"><meta property="og:image:secure_url" content="https://cdn.ex.com/seguro.jpg">`),
        PAGE,
      ),
    ).toBe('https://cdn.ex.com/seguro.jpg');
    expect(extractOgImage(head(`<meta name="twitter:image" content="https://cdn.ex.com/tw.jpg">`), PAGE)).toBe(
      'https://cdn.ex.com/tw.jpg',
    );
  });

  it('resolve URL relativa contra a página', () => {
    expect(extractOgImage(head(`<meta property="og:image" content="/img/foto.jpg">`), PAGE)).toBe(
      'https://www.exemplo.com.br/img/foto.jpg',
    );
  });

  it('sem foto: sem meta, http, svg, logo ou largura declarada pequena', () => {
    expect(extractOgImage(head(''), PAGE)).toBeNull();
    expect(extractOgImage(head(`<meta property="og:image" content="http://cdn.ex.com/a.jpg">`), PAGE)).toBeNull();
    expect(extractOgImage(head(`<meta property="og:image" content="https://cdn.ex.com/a.svg">`), PAGE)).toBeNull();
    expect(extractOgImage(head(`<meta property="og:image" content="https://cdn.ex.com/site-logo.png">`), PAGE)).toBeNull();
    expect(
      extractOgImage(
        head(`<meta property="og:image" content="https://cdn.ex.com/a.jpg"><meta property="og:image:width" content="200">`),
        PAGE,
      ),
    ).toBeNull();
  });
});

describe('isLikelyGenericImage', () => {
  it('pega padrão de site por palavra inteira do caminho', () => {
    expect(isLikelyGenericImage('https://ex.com/assets/logo.png')).toBe(true);
    expect(isLikelyGenericImage('https://ex.com/img/og-default.jpg')).toBe(true);
    expect(isLikelyGenericImage('https://ex.com/img/placeholder_1200.jpg')).toBe(true);
  });
  it('pega padrão em português (Câmara: imagens-compartilhamento/imagem-padrao.jpg)', () => {
    expect(isLikelyGenericImage('https://www.camara.leg.br/tema/assets/images/imagens-compartilhamento/imagem-padrao.jpg')).toBe(true);
  });
  it('pega arte com o nome do site (a mesma em toda matéria)', () => {
    const page = 'https://brasilinovador.com.br/2026/12/materia';
    expect(isLikelyGenericImage('https://brasilinovador.com.br/wp-content/uploads/2026/09/brasil-inovador-11.jpg', page)).toBe(true);
    // foto de matéria com o nome do site NO MEIO de outras palavras não é arte padrão
    expect(isLikelyGenericImage('https://brasilinovador.com.br/up/brasil-inovador-premia-startups.jpg', page)).toBe(false);
  });
  it('não confunde palavra que só CONTÉM o termo, nem domínio', () => {
    expect(isLikelyGenericImage('https://ex.com/2026/12/silicon-valley.jpg')).toBe(false);
    expect(isLikelyGenericImage('https://logos.cdn.com/2026/12/foto-da-materia.jpg')).toBe(false);
    expect(isLikelyGenericImage('https://ex.com/2026/12/defaultismo-politico.jpg')).toBe(false);
  });
});

describe('acceptImageResponse', () => {
  const ok = { status: 200, contentType: 'image/jpeg', contentLength: '257864' };
  it('aceita jpeg, png e webp pelo tipo REAL', () => {
    expect(acceptImageResponse(ok)).toBe(true);
    expect(acceptImageResponse({ ...ok, contentType: 'image/png' })).toBe(true);
    expect(acceptImageResponse({ ...ok, contentType: 'image/webp; charset=binary' })).toBe(true);
  });
  it('recusa bloqueio, html, gif e arquivo pequeno (ícone)', () => {
    expect(acceptImageResponse({ ...ok, status: 403, contentType: 'text/html' })).toBe(false);
    expect(acceptImageResponse({ ...ok, contentType: 'text/html' })).toBe(false);
    expect(acceptImageResponse({ ...ok, contentType: 'image/gif' })).toBe(false);
    expect(acceptImageResponse({ ...ok, contentLength: String(MIN_IMAGE_BYTES - 1) })).toBe(false);
  });
  it('tamanho desconhecido não derruba (servidor sem content-length)', () => {
    expect(acceptImageResponse({ ...ok, contentLength: null })).toBe(true);
  });
});

describe('dropSharedImages', () => {
  it('remove a foto repetida entre destaques (padrão do site) e mantém as únicas', () => {
    const out = dropSharedImages([
      { url: 'a', imagem_url: 'https://ex.com/arte.jpg' },
      { url: 'b', imagem_url: 'https://ex.com/arte.jpg' },
      { url: 'c', imagem_url: 'https://ex.com/unica.jpg' },
      { url: 'd' },
    ]);
    expect(out.map((i) => i.imagem_url)).toEqual([undefined, undefined, 'https://ex.com/unica.jpg', undefined]);
    expect('imagem_url' in out[0]).toBe(false);
  });
});

describe('decodeEntities', () => {
  it('decodifica nomeadas e numéricas', () => {
    expect(decodeEntities('a&amp;b&#38;c&#x26;d&quot;')).toBe('a&b&c&d"');
  });
});
