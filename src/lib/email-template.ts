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

/** Converte quebras de linha simples do corpo em parágrafos/quebras HTML. */
function corpoToHtml(corpo: string): string {
  return esc(corpo.trim()).replace(/\n{2,}/g, '</p><p style="margin:0 0 12px 0;">').replace(/\n/g, '<br>');
}

export type EmailTheme = 'light' | 'dark';

/** Tokens de cor por tema. O header (gradiente indigo + badge branco "N" +
 *  wordmark) e os botões de feedback (emerald/red) são IGUAIS nos dois temas —
 *  só o "chrome" do corpo muda. */
interface ThemeTokens {
  bodyBg: string;
  cardBg: string;
  cardBorder: string;
  intro: string;
  title: string;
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

const THEMES: Record<EmailTheme, ThemeTokens> = {
  light: {
    bodyBg: '#F8FAFC', cardBg: '#ffffff', cardBorder: '#E2E8F0',
    intro: '#0F172A', title: '#0F172A', meta: '#64748B', body: '#334155',
    link: '#4F46E5', divider: '#E2E8F0', helpful: '#64748B', footer: '#94A3B8',
    accent: '#4F46E5', boxBg: '#EEF2FF', boxBorder: '#C7D2FE',
  },
  dark: {
    bodyBg: '#0F172A', cardBg: '#1E293B', cardBorder: '#334155',
    intro: '#E2E8F0', title: '#F1F5F9', meta: '#64748B', body: '#94A3B8',
    link: '#818CF8', divider: '#334155', helpful: '#64748B', footer: '#64748B',
    accent: '#818CF8', boxBg: '#1E1B4B', boxBorder: '#3730A3',
  },
};

/** Resolve o tema: opção explícita → env `EMAIL_THEME` → 'light' (default).
 *  Default light mantém produção intacta; pra flipar pra dark depois, basta
 *  setar `EMAIL_THEME=dark` (sem mexer no código). ⚠️ dark mode em email é
 *  instável em alguns clients (Gmail dark inverte cores) — ver docs. */
function resolveTheme(explicit?: EmailTheme): EmailTheme {
  if (explicit) return explicit;
  return process.env.EMAIL_THEME === 'dark' ? 'dark' : 'light';
}

/**
 * Monta o HTML do email a partir do briefing (conteúdo já na voz final).
 * O LLM NÃO gera HTML — só conteúdo estruturado. Aqui o template é fixo,
 * controlado e consistente (base pra identidade visual depois).
 *
 * `opts.theme` escolhe light (default, produção) ou dark; sem opção, cai no env
 * `EMAIL_THEME`. Usa placeholders {{FEEDBACK_URL_YES/NO}} que delivery.ts
 * substitui após conhecer o delivery_id.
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

  const metaOf = (item: BriefingItem): string => {
    const fonte = esc(item.fonte);
    const data = formatItemDate(item.data_publicacao, locale);
    return data ? `${fonte} &middot; ${esc(data)}` : fonte; // fonte · data (data só quando válida)
  };
  // Link de compartilhamento → página pública /n/[briefingId]/[idx] (issue #6).
  // Só quando há briefingId (entrega real); no preview do CLI fica sem.
  const shareLinkOf = (idx: number): string =>
    opts.briefingId
      ? `<span style="margin:0 10px;color:${c.meta};">·</span><a href="${SITE_URL}/n/${opts.briefingId}/${idx}?utm_source=email&amp;utm_medium=share" style="font-size:14px;font-weight:600;color:${c.link};text-decoration:none;" target="_blank" rel="noopener">${t.shareItem}</a>`
      : '';
  const linksOf = (item: BriefingItem, idx: number): string =>
    `<a href="${item.url}" style="font-size:14px;font-weight:600;color:${c.link};text-decoration:none;" target="_blank" rel="noopener">${t.readSource}</a>${shareLinkOf(idx)}`;

  const renderDestaque = (item: BriefingItem, idx: number): string => {
    const secao = item.secao
      ? `<p style="margin:0 0 8px 0;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${c.accent};">${esc(item.secao)}</p>`
      : '';
    const subtitulo = item.subtitulo
      ? `<p style="margin:0 0 10px 0;font-size:16px;line-height:1.5;color:${c.intro};">${esc(item.subtitulo)}</p>`
      : '';
    const paragrafos = (item.paragrafos ?? [])
      .map((p) => `<p style="margin:0 0 14px 0;font-size:15px;line-height:1.7;color:${c.body};">${esc(p)}</p>`)
      .join('');
    const topicos = (item.topicos ?? []).length
      ? `<div style="margin:4px 0 16px 0;padding:2px 0 2px 14px;border-left:3px solid ${c.accent};">${(item.topicos ?? [])
          .map(
            (tp) =>
              `<p style="margin:0 0 8px 0;font-size:15px;line-height:1.6;color:${c.body};"><strong style="color:${c.title};">${esc(tp.rotulo)}:</strong> ${esc(tp.texto)}</p>`,
          )
          .join('')}</div>`
      : '';
    const fechamento = item.fechamento
      ? `<div style="margin:0 0 16px 0;padding:12px 16px;border-radius:10px;background:${c.boxBg};border:1px solid ${c.boxBorder};">
          <p style="margin:0 0 4px 0;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:${c.accent};">${t.whyItMatters}</p>
          <p style="margin:0;font-size:15px;line-height:1.6;color:${c.intro};">${esc(item.fechamento)}</p>
        </div>`
      : '';
    return `
      <div style="margin:0 0 32px 0;padding:0 0 32px 0;border-bottom:1px solid ${c.divider};">
        ${secao}
        <h2 style="margin:0 0 8px 0;font-size:21px;line-height:1.3;font-weight:700;">
          <a href="${item.url}" style="color:${c.title};text-decoration:none;" target="_blank" rel="noopener">${esc(item.titulo)}</a>
        </h2>
        ${subtitulo}
        <p style="margin:0 0 16px 0;font-size:12px;color:${c.meta};text-transform:uppercase;letter-spacing:0.04em;">${metaOf(item)}</p>
        ${paragrafos}${topicos}${fechamento}
        ${linksOf(item, idx)}
      </div>`;
  };

  // Legado (sem `formato`): o layout de antes da fase 1, bloco único de texto.
  const renderLegado = (item: BriefingItem, idx: number): string => `
      <div style="margin:0 0 28px 0;padding:0 0 28px 0;border-bottom:1px solid ${c.divider};">
        <h2 style="margin:0 0 8px 0;font-size:18px;line-height:1.35;font-weight:600;">
          <a href="${item.url}" style="color:${c.title};text-decoration:none;" target="_blank" rel="noopener">${esc(item.titulo)}</a>
        </h2>
        <p style="margin:0 0 10px 0;font-size:12px;color:${c.meta};text-transform:uppercase;letter-spacing:0.04em;">${metaOf(item)}</p>
        <p style="margin:0 0 14px 0;font-size:15px;line-height:1.65;color:${c.body};">${corpoToHtml(item.corpo)}</p>
        ${linksOf(item, idx)}
      </div>`;

  const blocosHtml = blocos
    .map(({ item, idx }) => (item.formato === 'destaque' ? renderDestaque(item, idx) : renderLegado(item, idx)))
    .join('\n');

  const rapidasHtml = rapidas.length
    ? `
      <div style="margin:0 0 32px 0;padding:0 0 24px 0;border-bottom:1px solid ${c.divider};">
        <p style="margin:0 0 16px 0;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:${c.accent};">${t.quickHits}</p>
        ${rapidas
          .map(
            ({ item }) => `
        <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:${c.body};">
          <span style="color:${c.accent};font-weight:700;">&rarr;</span>
          <a href="${item.url}" style="color:${c.title};text-decoration:none;font-weight:700;" target="_blank" rel="noopener">${esc(item.titulo)}.</a>
          ${esc(item.corpo)}
          <span style="font-size:12px;color:${c.meta};white-space:nowrap;">(${metaOf(item)})</span>
        </p>`,
          )
          .join('')}
      </div>`
    : '';

  const itemsHtml = `${blocosHtml}${rapidasHtml}`;

  // Data da edição no header (formato amigável; vazio se ausente/inválida).
  const headerDate = formatItemDate(briefing.data_referencia, locale);

  return `<!DOCTYPE html>
<html lang="${HTML_LANG[locale]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(briefing.assunto ?? t.titleFallback)}</title>
</head>
<body style="margin:0;padding:0;background:${c.bodyBg};">
  <div style="max-width:600px;margin:0 auto;padding:32px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="border-radius:14px;overflow:hidden;border:1px solid ${c.cardBorder};background:${c.cardBg};">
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
        ${intro ? `<p style="margin:0 0 28px 0;font-size:16px;line-height:1.6;color:${c.intro};">${corpoToHtml(intro)}</p>` : ''}
        ${itemsHtml}

        <div style="margin-top:8px;text-align:center;">
          <p style="margin:0 0 12px 0;font-size:14px;color:${c.helpful};">${t.helpful}</p>
          <a href="{{FEEDBACK_URL_YES}}" style="display:inline-block;margin:0 6px;padding:9px 20px;border-radius:8px;background:#059669;color:#fff;text-decoration:none;font-size:14px;font-weight:600;" target="_blank" rel="noopener">${t.yes}</a>
          <a href="{{FEEDBACK_URL_NO}}" style="display:inline-block;margin:0 6px;padding:9px 20px;border-radius:8px;background:#DC2626;color:#fff;text-decoration:none;font-size:14px;font-weight:600;" target="_blank" rel="noopener">${t.no}</a>
        </div>
      </div>
    </div>
    <!-- Footer padrão: marca, convite a compartilhar, ajuste de preferências e contato (issue #26) -->
    <div style="margin:22px 4px 0 4px;text-align:center;font-size:12px;line-height:1.7;color:${c.footer};">
      <p style="margin:0 0 12px 0;">
        <a href="${SITE_URL}" style="color:${c.link};text-decoration:none;font-weight:700;font-size:14px;letter-spacing:-0.01em;" target="_blank" rel="noopener">NewsFlow</a>
      </p>
      <p style="margin:0 0 6px 0;">
        ${t.footerShare}
        <a href="${SITE_URL}" style="color:${c.link};text-decoration:none;" target="_blank" rel="noopener">${esc(SITE_HOST)}</a>
      </p>
      <p style="margin:0 0 6px 0;">
        ${t.footerPrefs}
        <a href="${SITE_URL}/settings" style="color:${c.link};text-decoration:none;" target="_blank" rel="noopener">${t.footerPrefsLink}</a>.
      </p>
      <p style="margin:0 0 14px 0;">
        ${t.footerContact}
        <a href="mailto:${SUPPORT_EMAIL}" style="color:${c.link};text-decoration:none;">${SUPPORT_EMAIL}</a>
      </p>
      <p style="margin:0;opacity:0.75;">${t.footer}</p>
    </div>
  </div>
</body>
</html>`;
}
