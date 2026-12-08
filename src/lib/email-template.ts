import type { Briefing, BriefingItem } from './types';
import { HTML_LANG, INTL_LOCALE, type Locale } from './i18n';

/** Strings fixas do email (chrome) por idioma. O conteúdo (assunto/intro/corpo)
 *  já vem traduzido do briefing; aqui é só a moldura. */
const CHROME: Record<Locale, {
  readSource: string;
  shareItem: string;
  helpful: string;
  yes: string;
  no: string;
  footerShare: string;
  footerPrefs: string;
  footerPrefsLink: string;
  footerContact: string;
  footer: string;
  titleFallback: string;
  quickHits: string;
  whyItMatters: string;
  /** Crédito da foto do destaque ("Foto: <veículo>"). */
  photoCredit: string;
}> = {
  pt: {
    readSource: 'Ler na fonte →',
    shareItem: 'Compartilhar →',
    helpful: 'Isso foi útil?',
    yes: '👍 Sim',
    no: '👎 Não',
    footerShare: 'Gostou? Compartilhe o NewsFlow com um amigo:',
    footerPrefs: 'Quer ajustar temas ou frequência? Edite seu perfil nas',
    footerPrefsLink: 'configurações',
    footerContact: 'Críticas, sugestões ou problemas? Fale com a gente:',
    footer: 'Você recebe esses emails porque configurou seu perfil no NewsFlow.',
    titleFallback: 'Seu resumo',
    quickHits: 'Rápidas',
    whyItMatters: 'Por que importa',
    photoCredit: 'Foto',
  },
  en: {
    readSource: 'Read at source →',
    shareItem: 'Share →',
    helpful: 'Was this helpful?',
    yes: '👍 Yes',
    no: '👎 No',
    footerShare: 'Enjoying it? Share NewsFlow with a friend:',
    footerPrefs: 'Want to adjust topics or frequency? Edit your profile in',
    footerPrefsLink: 'settings',
    footerContact: 'Feedback, suggestions or issues? Reach out:',
    footer: 'You receive these emails because you set up your profile on NewsFlow.',
    titleFallback: 'Your briefing',
    quickHits: 'Quick hits',
    whyItMatters: 'Why it matters',
    photoCredit: 'Photo',
  },
  es: {
    readSource: 'Leer en la fuente →',
    shareItem: 'Compartir →',
    helpful: '¿Te resultó útil?',
    yes: '👍 Sí',
    no: '👎 No',
    footerShare: '¿Te gusta? Comparte NewsFlow con un amigo:',
    footerPrefs: '¿Quieres ajustar temas o frecuencia? Edita tu perfil en',
    footerPrefsLink: 'configuración',
    footerContact: '¿Críticas, sugerencias o problemas? Escríbenos:',
    footer: 'Recibes estos emails porque configuraste tu perfil en NewsFlow.',
    titleFallback: 'Tu resumen',
    quickHits: 'Breves',
    whyItMatters: 'Por qué importa',
    photoCredit: 'Foto',
  },
};

/** Site + contato pro footer. App URL do env (fallback domínio de produção);
 *  contato = endereço do sender no Resend (ver issue #26). */
const SITE_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://trynewsflow.com';
const SITE_HOST = SITE_URL.replace(/^https?:\/\//, '').replace(/\/$/, '');
const SUPPORT_EMAIL = 'news@trynewsflow.com';

/** Escapa texto pra HTML (previne quebra de layout e injeção). */
function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Formata a data de publicação (YYYY-MM-DD) pro idioma do leitor. Retorna ''
 * quando a data está ausente/inválida (não renderiza nada nesse caso — melhor
 * sem data do que "Invalid Date"). Usa timeZone UTC pra não deslocar o dia.
 */
export function formatItemDate(date: string | undefined, locale: Locale): string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

/**
 * Texto com parágrafos (\n\n) e quebras (\n) → um <p> POR parágrafo, cada um com
 * o estilo completo. Antes era um <p> aberto por fora e `</p><p style="margin">`
 * no meio: do 2º parágrafo em diante o texto perdia fonte/cor/tamanho e o Gmail
 * mostrava preto e menor (visto num email real, dez/2026).
 */
function paragraphsHtml(text: string, attrs: string): string {
  return text
    .trim()
    .split(/\n{2,}/)
    .filter((p) => p.trim())
    .map((p) => `<p ${attrs}>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export type EmailTheme = 'light' | 'dark';

/** Tokens de cor por tema. O header (gradiente indigo + badge branco "N" +
 *  wordmark) e os botões de feedback (emerald/red) são IGUAIS nos dois temas —
 *  só o "chrome" do corpo muda.
 *
 *  Escuro (dez/2026, pedido do Ayrton): fundo AZUL-MARINHO profundo (não cinza
 *  ardósia). A HIERARQUIA vem de uma escada de tom + tamanho + peso, não do
 *  contraste com o fundo: título branco puro 26px/800 → subtítulo branco azulado
 *  18px/500 → parágrafo cinza-azulado claro 16px/400 → fonte·data mais apagada.
 *  Antes título e parágrafo eram quase o mesmo branco e tudo se embaralhava. Todos os pares texto/fundo passam de 4.5:1 (WCAG AA) nos dois
 *  temas; o teste `contrastRatio` trava isso. */
interface ThemeTokens {
  bodyBg: string;
  cardBg: string;
  cardBorder: string;
  intro: string;
  title: string;
  /** Subtítulo do destaque (a "linha fina") — entre o título e o parágrafo. */
  subtitle: string;
  /** Rótulo em negrito dos tópicos ("Preços:") — tom de destaque, não de título. */
  label: string;
  meta: string;
  body: string;
  link: string;
  divider: string;
  helpful: string;
  footer: string;
  /** Rótulo da seção do destaque + barra dos tópicos. */
  accent: string;
  /** Caixa do "por que importa". */
  boxBg: string;
  boxBorder: string;
}

export const THEMES: Record<EmailTheme, ThemeTokens> = {
  light: {
    bodyBg: '#F8FAFC', cardBg: '#FFFFFF', cardBorder: '#E2E8F0',
    intro: '#1E293B', title: '#0F172A', subtitle: '#1E293B', label: '#4338CA',
    meta: '#64748B', body: '#475569',
    link: '#4F46E5', divider: '#E2E8F0', helpful: '#64748B', footer: '#64748B',
    accent: '#4F46E5', boxBg: '#EEF2FF', boxBorder: '#C7D2FE',
  },
  dark: {
    bodyBg: '#070E24', cardBg: '#0D1838', cardBorder: '#1F2D5C',
    intro: '#DDE4F7', title: '#FFFFFF', subtitle: '#DDE4F7', label: '#A5B4FC',
    meta: '#8C9CC8', body: '#C0CAE4',
    link: '#A5B4FC', divider: '#1F2D5C', helpful: '#A3B1D6', footer: '#A3B1D6',
    accent: '#A5B4FC', boxBg: '#16245A', boxBorder: '#2B3E8C',
  },
};

/** Inter onde o cliente carrega fonte da web (Mail da Apple/iOS, alguns outros);
 *  Gmail ignora fonte externa e cai na pilha do sistema — mesmo desenho geral. */
const FONT_STACK = "'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const FONT_LINK = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap';

/**
 * Modo escuro AUTOMÁTICO pelo cliente de email. O HTML sai no tema base (inline,
 * o que todo cliente lê) e cada elemento ganha uma classe de papel (`nf-title`,
 * `nf-body`...). Clientes que respeitam `prefers-color-scheme` (Mail da Apple,
 * iOS, Outlook Mac, Samsung...) trocam pra paleta escura NOSSA via este <style>
 * — em vez de inverter as cores por conta própria (que é como nascia texto escuro
 * em fundo escuro). `[data-ogsc]`/`[data-ogsb]` são os seletores do modo escuro
 * do Outlook.com. ⚠️ O app do Gmail ignora media query e aplica a inversão dele;
 * lá não há controle total (limite conhecido de email).
 */
function darkModeCss(d: ThemeTokens): string {
  const rules = (prefix: string) => `
${prefix}.nf-page{background:${d.bodyBg} !important;}
${prefix}.nf-card{background:${d.cardBg} !important;border-color:${d.cardBorder} !important;}
${prefix}.nf-title{color:${d.title} !important;}
${prefix}.nf-intro{color:${d.intro} !important;}
${prefix}.nf-subtitle{color:${d.subtitle} !important;}
${prefix}.nf-label{color:${d.label} !important;}
${prefix}.nf-body{color:${d.body} !important;}
${prefix}.nf-meta{color:${d.meta} !important;}
${prefix}.nf-link{color:${d.link} !important;}
${prefix}.nf-accent{color:${d.accent} !important;}
${prefix}.nf-helpful{color:${d.helpful} !important;}
${prefix}.nf-footer{color:${d.footer} !important;}
${prefix}.nf-divider{border-color:${d.divider} !important;}
${prefix}.nf-bar{border-left-color:${d.accent} !important;}
${prefix}.nf-box{background:${d.boxBg} !important;border-color:${d.boxBorder} !important;}`;
  return `
:root{color-scheme:light dark;supported-color-schemes:light dark;}
@media (prefers-color-scheme: dark){${rules('')}
}
${rules('[data-ogsc] ')}
[data-ogsb] .nf-page{background:${d.bodyBg} !important;}
[data-ogsb] .nf-card{background:${d.cardBg} !important;}
[data-ogsb] .nf-box{background:${d.boxBg} !important;}`;
}

/** Tela larga (Gmail web, Apple Mail no computador): o card volta a flutuar
 *  com espaço em volta, borda e cantos. Vem ANTES do darkModeCss pra a cor da
 *  borda do modo escuro prevalecer. Cliente que ignora media query fica no
 *  layout de celular (ponta a ponta), que também funciona no computador. */
function wideScreenCss(c: ThemeTokens): string {
  return `
@media only screen and (min-width:640px){
.nf-shell{padding:32px 0 !important;}
.nf-card{border:1px solid ${c.cardBorder} !important;border-radius:14px !important;}
}`;
}

/** Contraste WCAG entre duas cores #RRGGBB (1 a 21). Exportado pros testes. */
export function contrastRatio(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const f = (ch: number) => (ch <= 0.03928 ? ch / 12.92 : ((ch + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Resolve o tema: opção explícita → env `EMAIL_THEME` → 'light' (default).
 *  O tema base é o que vai inline; o escuro do cliente vem do `darkModeCss`. */
function resolveTheme(explicit?: EmailTheme): EmailTheme {
  if (explicit) return explicit;
  return process.env.EMAIL_THEME === 'dark' ? 'dark' : 'light';
}

/**
 * Monta o HTML do email a partir do briefing (conteúdo já na voz final).
 * O LLM NÃO gera HTML — só conteúdo estruturado. Aqui o template é fixo,
 * controlado e consistente.
 *
 * `opts.theme` escolhe o tema BASE light (default, produção) ou dark; sem opção,
 * cai no env `EMAIL_THEME`. Em qualquer caso o email também carrega o modo escuro
 * automático (`darkModeCss`). Usa placeholders {{FEEDBACK_URL_YES/NO}} que
 * delivery.ts substitui após conhecer o delivery_id.
 */
export function renderEmailHtml(
  briefing: Briefing,
  locale: Locale = 'pt',
  opts: { theme?: EmailTheme; briefingId?: string | null } = {},
): string {
  const t = CHROME[locale];
  const c = THEMES[resolveTheme(opts.theme)];
  const intro = briefing.intro?.trim() ?? '';

  // Fase 1: destaques (notícia completa e estruturada) no topo, depois o bloco
  // de rápidas. Item sem `formato` = briefing antigo → layout de bloco único.
  // O índice usado no link de compartilhamento é SEMPRE o do array original
  // (a página /n/[id]/[index] lê por ele), por isso carregamos `idx` junto.
  const indexed = briefing.itens.map((item, idx) => ({ item, idx }));
  const rapidas = indexed.filter(({ item }) => item.formato === 'rapida');
  const blocos = indexed.filter(({ item }) => item.formato !== 'rapida');

  // Estilos de texto reutilizados (classe de papel + inline do tema base).
  const bodyP = `class="nf-body" style="margin:0 0 18px 0;font-size:16px;line-height:1.75;font-weight:400;color:${c.body};"`;
  const label = (cls: string) =>
    `class="${cls}" style="margin:0 0 8px 0;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${c.accent};"`;
  const linkStyle = `class="nf-link" style="font-size:14px;font-weight:600;color:${c.link};text-decoration:none;"`;

  const metaOf = (item: BriefingItem): string => {
    const fonte = esc(item.fonte);
    const data = formatItemDate(item.data_publicacao, locale);
    return data ? `${fonte} &middot; ${esc(data)}` : fonte; // fonte · data (data só quando válida)
  };
  const metaP = (item: BriefingItem) =>
    `<p class="nf-meta" style="margin:0 0 22px 0;font-size:12px;font-weight:500;color:${c.meta};text-transform:uppercase;letter-spacing:0.06em;">${metaOf(item)}</p>`;
  // Link de compartilhamento → página pública /n/[briefingId]/[idx] (issue #6).
  // Só quando há briefingId (entrega real); no preview do CLI fica sem.
  const shareLinkOf = (idx: number): string =>
    opts.briefingId
      ? `<span class="nf-meta" style="margin:0 10px;color:${c.meta};">·</span><a href="${SITE_URL}/n/${opts.briefingId}/${idx}?utm_source=email&amp;utm_medium=share" ${linkStyle} target="_blank" rel="noopener">${t.shareItem}</a>`
      : '';
  const linksOf = (item: BriefingItem, idx: number): string =>
    `<a href="${item.url}" ${linkStyle} target="_blank" rel="noopener">${t.readSource}</a>${shareLinkOf(idx)}`;
  // Título = topo da escada: maior, mais pesado e mais claro (escuro) / escuro
  // (claro) que tudo abaixo. A hierarquia vem de TAMANHO + PESO + TOM, não de
  // contraste com o fundo (o fundo é o mesmo pra todo mundo).
  const titleH2 = (item: BriefingItem, size: number) => `
        <h2 style="margin:0 0 12px 0;font-size:${size}px;line-height:1.25;font-weight:800;letter-spacing:-0.02em;">
          <a href="${item.url}" class="nf-title" style="color:${c.title};text-decoration:none;" target="_blank" rel="noopener">${esc(item.titulo)}</a>
        </h2>`;

  const renderDestaque = (item: BriefingItem, idx: number): string => {
    const secao = item.secao ? `<p ${label('nf-accent')}>${esc(item.secao)}</p>` : '';
    const subtitulo = item.subtitulo
      ? `<p class="nf-subtitle" style="margin:0 0 14px 0;font-size:18px;line-height:1.5;font-weight:500;color:${c.subtitle};">${esc(item.subtitulo)}</p>`
      : '';
    const paragrafos = (item.paragrafos ?? []).map((p) => `<p ${bodyP}>${esc(p)}</p>`).join('');
    const topicos = (item.topicos ?? []).length
      ? `<div class="nf-bar" style="margin:4px 0 18px 0;padding:2px 0 2px 14px;border-left:3px solid ${c.accent};">${(item.topicos ?? [])
          .map(
            (tp) =>
              `<p class="nf-body" style="margin:0 0 10px 0;font-size:16px;line-height:1.65;color:${c.body};"><strong class="nf-label" style="color:${c.label};font-weight:700;">${esc(tp.rotulo)}:</strong> ${esc(tp.texto)}</p>`,
          )
          .join('')}</div>`
      : '';
    const fechamento = item.fechamento
      ? `<div class="nf-box" style="margin:0 0 18px 0;padding:14px 16px;border-radius:10px;background:${c.boxBg};border:1px solid ${c.boxBorder};">
          <p class="nf-accent" style="margin:0 0 4px 0;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:${c.accent};">${t.whyItMatters}</p>
          <p class="nf-subtitle" style="margin:0;font-size:16px;line-height:1.65;font-weight:500;color:${c.subtitle};">${esc(item.fechamento)}</p>
        </div>`
      : '';
    // Foto (fase 3): og:image da matéria, direto do site do veículo, com crédito
    // e link pra matéria. `width` em ATRIBUTO porque o Outlook ignora largura
    // em CSS; 544 = largura útil do card (600 − 2×28 de padding interno).
    const foto = item.imagem_url
      ? `<a href="${item.url}" target="_blank" rel="noopener" style="text-decoration:none;">
          <img src="${esc(item.imagem_url)}" width="544" alt="${esc(item.titulo)}" style="display:block;width:100%;max-width:544px;height:auto;border:0;border-radius:10px;" />
        </a>
        <p class="nf-meta" style="margin:8px 0 22px 0;font-size:11px;color:${c.meta};">${t.photoCredit}: ${esc(item.fonte)}</p>`
      : '';
    return `
      <div class="nf-divider" style="margin:0 0 40px 0;padding:0 0 36px 0;border-bottom:1px solid ${c.divider};">
        ${secao}${titleH2(item, 26)}
        ${subtitulo}
        ${metaP(item)}
        ${foto}${paragrafos}${topicos}${fechamento}
        ${linksOf(item, idx)}
      </div>`;
  };

  // Legado (sem `formato`): o layout de antes da fase 1, bloco único de texto.
  const renderLegado = (item: BriefingItem, idx: number): string => `
      <div class="nf-divider" style="margin:0 0 28px 0;padding:0 0 28px 0;border-bottom:1px solid ${c.divider};">
        ${titleH2(item, 21)}
        ${metaP(item)}
        ${paragraphsHtml(item.corpo, bodyP)}
        ${linksOf(item, idx)}
      </div>`;

  const blocosHtml = blocos
    .map(({ item, idx }) => (item.formato === 'destaque' ? renderDestaque(item, idx) : renderLegado(item, idx)))
    .join('\n');

  const rapidasHtml = rapidas.length
    ? `
      <div class="nf-divider" style="margin:0 0 32px 0;padding:0 0 24px 0;border-bottom:1px solid ${c.divider};">
        ${blocos.length ? `<p ${label('nf-accent')}>${t.quickHits}</p>` : '' /* edição só de rápidas (modo resumo): sem rótulo solto no topo */}
        ${rapidas
          .map(
            ({ item }) => `
        <div style="margin:0 0 22px 0;">
          <p style="margin:0 0 6px 0;font-size:17px;line-height:1.35;font-weight:700;letter-spacing:-0.01em;">
            <span class="nf-accent" style="color:${c.accent};">&rarr;</span>
            <a href="${item.url}" class="nf-title" style="color:${c.title};text-decoration:none;" target="_blank" rel="noopener">${esc(item.titulo)}</a>
          </p>
          <p class="nf-body" style="margin:0 0 6px 0;font-size:15px;line-height:1.65;color:${c.body};">${esc(item.corpo)}</p>
          <p class="nf-meta" style="margin:0;font-size:12px;font-weight:500;color:${c.meta};text-transform:uppercase;letter-spacing:0.06em;">${metaOf(item)}</p>
        </div>`,
          )
          .join('')}
      </div>`
    : '';

  const itemsHtml = `${blocosHtml}${rapidasHtml}`;

  // Data da edição no header (formato amigável; vazio se ausente/inválida).
  const headerDate = formatItemDate(briefing.data_referencia, locale);
  const footerLink = `class="nf-link" style="color:${c.link};text-decoration:none;"`;

  return `<!DOCTYPE html>
<html lang="${HTML_LANG[locale]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${esc(briefing.assunto ?? t.titleFallback)}</title>
<link rel="stylesheet" href="${FONT_LINK}">
<style>${wideScreenCss(c)}${darkModeCss(THEMES.dark)}
</style>
</head>
<body class="nf-page" style="margin:0;padding:0;background:${c.bodyBg};">
 <div class="nf-page" style="background:${c.bodyBg};">
  <!-- Celular (base, inline): card de ponta a ponta, SEM moldura externa — o
       texto ganha a largura toda e o respiro vem só do padding interno.
       Tela larga (media query): card flutuante com borda e cantos. -->
  <div class="nf-shell" style="max-width:600px;margin:0 auto;padding:0;font-family:${FONT_STACK};">
    <div class="nf-card" style="overflow:hidden;background:${c.cardBg};">
      <!-- Header de marca: gradiente indigo (cor sólida de fallback p/ clients sem gradient) -->
      <div style="background-color:#4F46E5;background-image:linear-gradient(135deg,#312E81,#4F46E5);padding:22px 28px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
          <tr>
            <td style="vertical-align:middle;">
              <span style="display:inline-block;width:34px;height:34px;line-height:34px;text-align:center;background:#ffffff;border-radius:9px;color:#4F46E5;font-size:20px;font-weight:700;vertical-align:middle;">N</span>
              <span style="margin-left:10px;font-size:20px;font-weight:700;color:#ffffff;letter-spacing:-0.02em;vertical-align:middle;">NewsFlow</span>
            </td>
            ${headerDate ? `<td style="vertical-align:middle;text-align:right;font-size:13px;color:#E0E7FF;">${esc(headerDate)}</td>` : ''}
          </tr>
        </table>
      </div>

      <!-- Conteúdo -->
      <div style="padding:32px 28px;">
        ${intro ? paragraphsHtml(intro, `class="nf-intro" style="margin:0 0 28px 0;font-size:17px;line-height:1.6;color:${c.intro};"`) : ''}
        ${itemsHtml}

        <div style="margin-top:8px;text-align:center;">
          <p class="nf-helpful" style="margin:0 0 12px 0;font-size:14px;color:${c.helpful};">${t.helpful}</p>
          <a href="{{FEEDBACK_URL_YES}}" style="display:inline-block;margin:0 6px;padding:9px 20px;border-radius:8px;background:#059669;color:#fff;text-decoration:none;font-size:14px;font-weight:600;" target="_blank" rel="noopener">${t.yes}</a>
          <a href="{{FEEDBACK_URL_NO}}" style="display:inline-block;margin:0 6px;padding:9px 20px;border-radius:8px;background:#DC2626;color:#fff;text-decoration:none;font-size:14px;font-weight:600;" target="_blank" rel="noopener">${t.no}</a>
        </div>
      </div>
    </div>
    <!-- Footer padrão: marca, convite a compartilhar, ajuste de preferências e contato (issue #26) -->
    <div class="nf-footer" style="margin:0;padding:24px 28px 32px 28px;text-align:center;font-size:12px;line-height:1.7;color:${c.footer};">
      <p style="margin:0 0 12px 0;">
        <a href="${SITE_URL}" class="nf-link" style="color:${c.link};text-decoration:none;font-weight:700;font-size:14px;letter-spacing:-0.01em;" target="_blank" rel="noopener">NewsFlow</a>
      </p>
      <p style="margin:0 0 6px 0;">
        ${t.footerShare}
        <a href="${SITE_URL}" ${footerLink} target="_blank" rel="noopener">${esc(SITE_HOST)}</a>
      </p>
      <p style="margin:0 0 6px 0;">
        ${t.footerPrefs}
        <a href="${SITE_URL}/settings" ${footerLink} target="_blank" rel="noopener">${t.footerPrefsLink}</a>.
      </p>
      <p style="margin:0 0 14px 0;">
        ${t.footerContact}
        <a href="mailto:${SUPPORT_EMAIL}" ${footerLink}>${SUPPORT_EMAIL}</a>
      </p>
      <p style="margin:0;">${t.footer}</p>
    </div>
  </div>
 </div>
</body>
</html>`;
}
