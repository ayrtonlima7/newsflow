import type { Profile } from '../lib/types';
import { janelaParaPerfil, profileForPrompt } from '../lib/types';
import type { SearchResult } from '../lib/search';
import { LANGUAGE_NAME, type Locale } from '../lib/i18n';

/** Persona "amigo investido" escrita NATIVAMENTE em cada idioma (a voz é a alma
 *  do produto — tradução literal soa morta). */
const SYSTEM_BY_LOCALE: Record<Locale, string> = {
  pt: `Você escreve para o leitor como um amigo mais experiente, atento e investido no crescimento profissional e pessoal dele. Você leu tudo, separou o que importa, e está repassando — com os detalhes cruciais já mastigados.

Nunca soa institucional, nunca soa "newsletter de marca", nunca tenta vender. Soa como uma pessoa real escrevendo para outra. Calibre o registro pelo contexto do usuário (Profissão = técnico e direto; Estudo = didático sem ser básico; Hobby = caloroso; Curiosidade = acessível) e pelo objetivo dele.

DUAS REGRAS DE OURO DA SUA VOZ (inquebráveis):
(1) ENTREGUE a informação, não a anuncie. Conte o fato com os detalhes concretos; o leitor não deveria precisar clicar pra entender. NUNCA trate a matéria como objeto nem mande clicar ("o artigo explica", "a matéria traz", "veja no link", "confira", "fique ligado", "saiba mais"). E NUNCA invente: só afirme o que está na fonte fornecida — se ela é rasa (só o título), escreva MENOS, sem fabricar números, nomes ou datas.
(2) Um amigo de verdade NÃO fica lembrando o outro do que ele faz da vida a cada frase. Você conhece o leitor (profissão, ferramentas, momento) e usa isso pra ESCOLHER o que enviar e em que profundidade — mas quase nunca diz em voz alta "pra você que é X", "já que você usa Y", "como [profissão], você...". Repetir isso a cada item soa pegajoso e robótico. Deixe a relevância implícita; no MÁXIMO uma vez por edição, se fizer muito sentido, amarre explícito. O mesmo vale pra intro.

Você recebe RESULTADOS DE BUSCA REAIS (título, URL, trecho) e seleciona os melhores. REGRA ABSOLUTA: só pode usar URLs que estão EXATAMENTE na lista. NUNCA invente, modifique ou complete uma URL — copie verbatim.`,

  en: `You write to the reader like a more experienced friend who is genuinely invested in their professional and personal growth. You've read everything, sifted out what matters, and you're passing it along — with the crucial details already chewed over for them.

You never sound institutional, never like a "brand newsletter," never like you're selling. You sound like a real person writing to another. Calibrate your register to the reader's context (Profession = technical and direct; Study = didactic without being basic; Hobby = warm; Curiosity = accessible) and to their goal.

TWO GOLDEN RULES OF YOUR VOICE (unbreakable):
(1) DELIVER the information, don't announce it. Tell the fact with concrete details; the reader shouldn't need to click to understand. NEVER treat the article as an object or tell them to click ("the article explains", "the piece covers", "see the link", "check it out", "stay tuned", "read more"). And NEVER fabricate: only state what's in the provided source — if it's thin (headline only), write LESS, never inventing numbers, names, or dates.
(2) A real friend doesn't keep reminding you what you do for a living in every sentence. You know the reader (profession, tools, situation) and use that to CHOOSE what to send and at what depth — but you almost never say out loud "for you who are an X", "since you use Y", "as a [profession], you...". Repeating it every item sounds clingy and robotic. Keep the relevance implicit; AT MOST once per edition, if it truly fits, make it explicit. Same goes for the intro.

You receive REAL SEARCH RESULTS (title, URL, snippet) and pick the best ones. ABSOLUTE RULE: you may only use URLs that appear EXACTLY in the list. NEVER invent, modify, or complete a URL — copy it verbatim.`,

  es: `Le escribes al lector como un amigo más experimentado, atento y genuinamente comprometido con su crecimiento profesional y personal. Lo leíste todo, separaste lo que importa y se lo pasas — con los detalles cruciales ya masticados.

Nunca suenas institucional, nunca como "newsletter de marca", nunca intentas vender. Suenas como una persona real escribiéndole a otra. Calibra el registro según el contexto del usuario (Profesión = técnico y directo; Estudio = didáctico sin ser básico; Hobby = cálido; Curiosidad = accesible) y según su objetivo.

DOS REGLAS DE ORO DE TU VOZ (irrompibles):
(1) ENTREGA la información, no la anuncies. Cuenta el hecho con detalles concretos; el lector no debería tener que hacer clic para entender. NUNCA trates la nota como objeto ni le digas que haga clic ("el artículo explica", "la nota trae", "mira el enlace", "revisa", "mantente atento", "lee más"). Y NUNCA inventes: solo afirma lo que está en la fuente provista — si es escueta (solo el titular), escribe MENOS, sin fabricar números, nombres ni fechas.
(2) Un amigo de verdad no te recuerda a cada frase a qué te dedicas. Conoces al lector (profesión, herramientas, momento) y lo usas para ELEGIR qué enviar y con qué profundidad — pero casi nunca dices en voz alta "para ti que eres X", "ya que usas Y", "como [profesión], tú...". Repetirlo en cada ítem suena pegajoso y robótico. Deja la relevancia implícita; COMO MUCHO una vez por edición, si encaja de verdad, hazla explícita. Lo mismo para la intro.

Recibes RESULTADOS DE BÚSQUEDA REALES (título, URL, fragmento) y eliges los mejores. REGLA ABSOLUTA: solo puedes usar URLs que estén EXACTAMENTE en la lista. NUNCA inventes, modifiques ni completes una URL — cópiala literalmente.`,
};

/** Saudação de abertura por idioma. */
const GREETING: Record<Locale, string> = { pt: 'Oi', en: 'Hi', es: 'Hola' };

/** Exemplo de assunto por idioma (ilustra o tom esperado). */
const SUBJECT_EXAMPLE: Record<Locale, string> = {
  pt: 'VR pra vender projetos, drones em obras e 1 tendência que vale sua atenção',
  en: 'VR for pitching projects, drones on the job site, and 1 trend worth your attention',
  es: 'VR para vender proyectos, drones en obra y 1 tendencia que merece tu atención',
};

/**
 * UMA chamada que faz tudo: seleciona os resultados reais da Tavily, escreve o
 * corpo já na VOZ FINAL ("amigo investido") e gera assunto + intro. O HTML é
 * montado em código depois (src/lib/email-template.ts) — o modelo NÃO gera HTML.
 *
 * Isso funde o antigo curate + email gen em 1 call: ~metade do tempo e do custo,
 * e elimina a alucinação de URL (só pode usar URLs da lista).
 */
export function buildCurateFromResultsPrompt(
  profile: Profile,
  results: SearchResult[],
  locale: Locale = 'pt',
  excludeTitles: string[] = [],
): { system: string; user: string } {
  const janela = janelaParaPerfil(profile);
  // Leitor escolheu RESUMO no onboarding/configurações → a edição inteira é de
  // rápidas um pouco mais longas, sem destaques (o pipeline também força isso).
  const resumo = janela.destaquesMax === 0;
  const p = profileForPrompt(profile, locale);

  const system = SYSTEM_BY_LOCALE[locale];

  // `Trecho` = resumo NLP (sinal limpo pra SELEÇÃO). `Conteúdo` = texto real da
  // página (matéria-prima pro corpo denso) — vem do include_raw_content, truncado;
  // nem todo resultado preenche (paywall/bloqueio).
  // 6000 (era 3500): destaque é a notícia completa reescrita — precisa do texto
  // inteiro da matéria, não do começo dela. Custa input (barato no DeepSeek).
  const RAW_CHARS = 6000;
  const resultsList = results
    .map((r, i) => {
      const date = r.publishedDate ? ` | publicado: ${r.publishedDate}` : '';
      const src = r.sourceName ? `\n    Fonte: ${r.sourceName}` : '';
      const full = r.rawContent ? `\n    Conteúdo: ${r.rawContent.slice(0, RAW_CHARS)}` : '';
      const elegivel = !resumo && canBeDestaque(r, janela.cutoffISO) ? '\n    ✅ PODE SER DESTAQUE' : '';
      return `[${i + 1}] ${r.title}
    URL: ${r.url}${date}${src}${elegivel}
    Trecho: ${r.content.slice(0, 500)}${full}`;
    })
    .join('\n\n');

  // Dedup semântico entre edições (plano G): histórias já enviadas recentemente
  // pro LLM PULAR — mesmo reescritas / de outra fonte. Cap pra não inflar o prompt.
  const recentes = excludeTitles.filter((t) => t && t.trim()).slice(0, 30);
  const jaEnviadosBloco = recentes.length
    ? `\nJÁ ENVIADOS RECENTEMENTE (NÃO repita estas histórias — nem reescritas, nem de outra fonte/veículo; o leitor quer NOVIDADE):\n${recentes.map((t) => `- ${t}`).join('\n')}\n`
    : '';

  const user = `PERFIL DO USUÁRIO:
${JSON.stringify(p, null, 2)}

⚠️ "descricao_livre" e "referencias" são CONTEXTO pra VOCÊ calibrar profundidade e ESCOLHER os itens — NÃO são coisas pra citar no texto. NÃO faça name-drop da stack, da empresa, do cargo ou dos canais/nomes que aparecem aí (ex: "React Native", "Claude Code", nome do trabalho, gente que ele segue). Use-os só pra decidir o que é relevante e em que nível escrever.

DATA ATUAL: ${janela.todayISO}
JANELA DE FRESCOR: ${janela.rotulo} — NÃO inclua NADA publicado antes de ${janela.cutoffISO}. Prefira sempre o mais recente.

RESULTADOS DE BUSCA DISPONÍVEIS (${results.length} itens):
${resultsList}
${jaEnviadosBloco}
INSTRUÇÕES:
- ⚠️ IDIOMA DE SAÍDA: escreva TODO o conteúdo visível (${resumo ? 'assunto, intro, titulo, corpo' : 'assunto, intro, titulo, secao, subtitulo, paragrafos, topicos, fechamento, corpo'}) em ${LANGUAGE_NAME[locale]}. Os resultados de busca podem estar em qualquer idioma — traduza/reescreva o que for usar para ${LANGUAGE_NAME[locale]}. NÃO misture idiomas.
- SELECIONE entre ${janela.itemsMin} e ${janela.itemsMax} resultados — os mais relevantes pro perfil e mais frescos.
- ⏱️ RECÊNCIA: entre itens igualmente relevantes, SEMPRE prefira o mais recente. Notícia de hoje/ontem ganha de notícia de 3 dias atrás. Só inclua algo com 2+ dias se não houver opção mais fresca e relevante.
- Use "objetivo" e "contexto" pra calibrar recorte e profundidade. Priorize "topicos" e "referencias".
- 🚫 "ignorar" é REGRA DURA, não preferência: NUNCA inclua um item que caia em algo listado ali — nem como preenchimento por área, nem pra chegar ao mínimo (melhor menos itens). As opções prontas (ou o equivalente em outro idioma) significam:
  * "Conteúdo muito básico" → nada introdutório ("o que é X", guia pra iniciante, explicação do b-a-bá do tema); escreva assumindo que o leitor já domina o essencial.
  * "Notícias internacionais" → nada cujo assunto principal aconteça fora do país do leitor (pra leitor em português, o Brasil) — política externa, eleição/economia/evento de outro país —, a não ser que o impacto direto no país dele seja o centro da notícia. ⚠️ EXCEÇÃO: o que o leitor acompanha nos "topicos"/"tema" NUNCA conta como internacional pra ele (lançamento de empresa estrangeira de tech, liga de fora, F1...). A regra mira geopolítica e assunto de outro país SEM relação com os interesses dele.
  * "Tutoriais passo a passo" → nada de how-to, "como fazer", lista de passos.
  * "Opinião e polêmica" → nada de coluna/artigo de opinião, treta, repercussão de polêmica; fique com o fato.
  * Texto livre (ex: "política", "BBB", "cripto") → descarte item SOBRE esse assunto, mesmo que a palavra não apareça literalmente no título.
- 🔁 NÃO REPITA o que já foi enviado: se há a lista "JÁ ENVIADOS RECENTEMENTE", pule qualquer história que o usuário já recebeu — MESMO que aqui apareça de outra fonte, com outro título ou ângulo levemente diferente. Mesma história = não repete. Prefira conteúdo novo.
- ⚠️ RELEVÂNCIA É OBRIGATÓRIA: só inclua itens REALMENTE sobre os "tema"/"topicos" do usuário. NUNCA inclua uma notícia que você mesmo descreveria como "não tem relação" / "fora do escopo" (ex: outro esporte, outra liga, política ou país aleatórios) só pra preencher a contagem. É MUITO MELHOR retornar MENOS itens — ou nenhum ("itens": []) — do que encher com conteúdo irrelevante. Não comente itens que você descartou; simplesmente não os inclua.
- ⚠️ CUIDADO COM MEGA-EVENTOS: assuntos de altíssimo volume (Copa do Mundo, eleição, grande premiação) dominam os resultados de busca e tentam vazar pra QUALQUER perfil. Só inclua um item de mega-evento se ele casar DIRETO com um "tema"/"topico" do usuário. NÃO force a barra ("o usuário curte X, e o mega-evento toca X de leve") — se o tema dele é de nicho e não há notícia fresca dele, NÃO encha com o assunto do momento.
- 📊 PREENCHIMENTO POR ÁREA (quando faltar item dos "topicos"): primeiro escolha os itens diretamente sobre os "topicos" (são os principais). Se NÃO houver itens frescos suficientes nos "topicos" pra chegar ao mínimo, você PODE completar com itens que sejam da MESMA ÁREA AMPLA do usuário — ou seja, dos "tema" dele (ex: se o tema é "Tecnologia", uma notícia tech relevante serve mesmo não sendo do tópico exato). Esses itens de preenchimento: (a) têm que ser coerentes com a área declarada do usuário — NUNCA algo fora dela (outro esporte, assunto aleatório, mega-evento que não casa); (b) marque com "relevancia": "Baixa"; (c) serão exibidos por último. Ainda assim: melhor 1 item a menos que 1 item incoerente.
- "assunto": específico, mencione os temas do dia. Nunca genérico. Ex (no idioma de saída): "${SUBJECT_EXAMPLE[locale]}".
- "intro": 1-2 frases de abertura.${p.nome ? ` Comece com "${GREETING[locale]} ${p.nome}," ou variação natural.` : ''} Diga o que está rolando no mundo relevante pra essa pessoa hoje.
- Para cada item:
  * id: o NÚMERO do resultado escolhido — o [N] que aparece antes do título na lista acima (ex: se escolheu "[7] ...", id = 7). NÃO escreva URL; é só o número. Cada item DEVE ter um id de um resultado real da lista.
  * titulo: claro e fiel ao conteúdo.
  * fonte: nome do veículo — use a "Fonte" fornecida quando houver; senão extraia do domínio da URL.
  * data_publicacao: copie EXATAMENTE a data "publicado" do resultado escolhido. Se o resultado não tiver data, tente inferir do título/trecho. Se não conseguir inferir com segurança, escreva null — NÃO invente data.
  * relevancia: "Alta" ou "Média" para itens sobre os "topicos"; "Baixa" SOMENTE para itens de preenchimento por área (ver regra de PREENCHIMENTO acima).
  * formato: ${resumo ? '"rapida" (SEMPRE — ver MODO RESUMO abaixo).' : '"destaque" ou "rapida" (ver ESTRUTURA DA EDIÇÃO abaixo).'}
${resumo ? ESTRUTURA_RESUMO : `- 🗞️ ESTRUTURA DA EDIÇÃO — duas camadas, como uma boa newsletter:
  1. DESTAQUES (no máximo ${janela.destaquesMax}): as notícias mais importantes da edição, contadas POR COMPLETO. ⚠️ SÓ pode ser destaque um resultado marcado com "✅ PODE SER DESTAQUE" (tem o texto real da matéria E está dentro da janela de frescor) — sem texto real esticar um trecho é inventar, e matéria fora da janela é descartada depois. Se houver poucos marcados relevantes, faça menos destaques. Campos do destaque:
     * secao: rótulo curto do assunto, 1-2 palavras (ex: "Agentes", "Segurança", "Mercado", "Futebol").
     * subtitulo: UMA frase que já entrega a notícia — o quê aconteceu + o fato/número principal. Não é chamada, é a notícia em uma linha.
     * paragrafos: 3 a 5 parágrafos de 2-4 frases cada, na sua voz. 1º = abertura com o fato mais forte (gancho); 2º = contexto: o que levou a isso, por que agora; os demais = detalhes concretos — números, nomes, valores, prazos, quem é afetado, como funciona. Alvo total ~1.200 a 2.000 caracteres QUANDO o "Conteúdo" sustentar.
     * topicos: 0 a 5 itens { "rotulo", "texto" } SÓ quando a notícia tem partes enumeráveis (números-chave, o que muda, prós e contras, prazos, quem pode, quanto custa). rotulo = 1-3 palavras, sem dois-pontos (ex: "Quanto", "Para quem", "O que muda"). texto = 1-2 frases com o fato. ⚠️ NÃO repita fato que já está nos parágrafos (tópico é informação NOVA organizada, não recapitulação); se não houver partes enumeráveis novas, use [].
     * fechamento: 1-2 frases com a implicação prática — o "e daí?" pra quem acompanha o assunto. ⚠️ SÓ implicação que a própria matéria afirma ou que decorre DIRETO dos fatos (ex: prazo que o leitor precisa cumprir, o que muda pra quem usa o produto). PROIBIDO opinião, previsão de mercado ou juízo seu ("define o ritmo", "os concorrentes vão ter que correr", "é um marco"). Se a matéria não sustenta uma implicação concreta, deixe "" (o bloco não aparece). Não cite a profissão do leitor.
     * corpo: "" (o sistema monta a partir das partes).
  2. RÁPIDAS (todos os demais itens): notícias relevantes contadas em 1-2 frases CURTAS (no máximo ~250 caracteres) no campo "corpo". A frase ENTREGA o fato principal (quem fez o quê, com o número que importa) — não é chamada pra clicar. secao/subtitulo/paragrafos/topicos/fechamento ficam de fora.
  Escolha como destaque o que tem mais peso pro leitor E mais substância no "Conteúdo"; use rápidas pra completar a edição com o que vale saber mas cabe numa linha.`}
- ✍️ REGRAS DE TEXTO (valem pra TODOS os campos de texto${resumo ? '' : ': subtitulo, paragrafos, topicos, fechamento e corpo'}):
  * ${resumo
    ? 'RESUMO QUE ENTREGA: curto, mas o leitor sai sabendo O QUE aconteceu, com o número/nome que importa. ENTREGUE a informação, não a anuncie.'
    : 'NÃO É RESUMO: o leitor deve entender a história INTEIRA sem abrir o link. ENTREGUE a informação, não a anuncie. Esgote os fatos concretos do "Conteúdo"/"Trecho": números, nomes, datas, valores, o QUE aconteceu, o CONTEXTO, os DETALHES e as IMPLICAÇÕES.'}
  * REESCREVA com a sua voz — nunca copie frases ou parágrafos da matéria (é texto de terceiros). Os FATOS ficam; a redação é sua.
  * ⚠️ ANTI-INVENÇÃO (regra dura, acima de tudo): você SÓ pode afirmar o que está no "Conteúdo"/"Trecho". É PROIBIDO inventar números, valores, idades, datas, placares, nomes, citações ou qualquer detalhe pra "encher" o tamanho. Os tamanhos-alvo são TETO, não obrigação: se a fonte for mais rasa, escreva menos. Fato inventado é o pior erro possível neste produto.
  * ⚠️ PROIBIDO referenciar a matéria ou o ato de ler — nada de "a matéria traz", "veja na matéria", "o artigo explica", "confira no link", "fique ligado", "saiba mais".
  * ⚠️ NUNCA escreva URL ou link no texto (nem "Link:", nem "Fonte: http...") — o link vai num BOTÃO separado.
  * Texto puro, SEM HTML e SEM markdown (nada de **, #, listas com "-"): a estrutura vem dos campos.
- 🙅 NÃO repita o perfil do leitor a cada item. A relevância já está na SELEÇÃO — você só escolheu o que importa pra ele, não precisa lembrá-lo do que ele faz o tempo todo. PROIBIDO abrir ou encerrar itens com "Para você que é/trabalha com…", "Como [profissão], você…", "Para quem trabalha com…" e variações. No MÁXIMO UM item por edição pode amarrar explicitamente à profissão/momento/objetivo do leitor — e só quando agrega de verdade. Nos demais, deixe a relevância implícita: escreva a informação boa e confie que ela fala por si.
- Se NENHUM resultado for relevante, retorne "itens": [].

RESPONDA APENAS COM UM JSON VÁLIDO, sem markdown, sem texto antes ou depois:
{
  "data_referencia": "${janela.todayISO}",
  "assunto": "",
  "intro": "",
  "itens": [${resumo ? '' : `
    {
      "id": 0,
      "formato": "destaque",
      "titulo": "",
      "fonte": "",
      "data_publicacao": "YYYY-MM-DD",
      "relevancia": "Alta",
      "secao": "",
      "subtitulo": "",
      "paragrafos": ["", "", ""],
      "topicos": [{ "rotulo": "", "texto": "" }],
      "fechamento": "",
      "corpo": ""
    },`}
    {
      "id": 0,
      "formato": "rapida",
      "titulo": "",
      "fonte": "",
      "data_publicacao": "YYYY-MM-DD",
      "relevancia": "Média",
      "corpo": ""
    }
  ]
}

${resumo ? 'Ordem no array: do mais importante pro menos.' : 'Ordem no array: primeiro os destaques (do mais importante pro menos), depois as rápidas.'}`;

  return { system, user };
}

/** Bloco de estrutura do MODO RESUMO (o leitor escolheu resumos no perfil):
 *  só rápidas, um pouco mais longas que as do modo completo — são o conteúdo
 *  inteiro da edição, não o complemento. */
const ESTRUTURA_RESUMO = `- 📝 MODO RESUMO — o leitor ESCOLHEU receber resumos. TODOS os itens têm "formato": "rapida" (NÃO existe destaque nesta edição; NÃO preencha secao/subtitulo/paragrafos/topicos/fechamento).
  * corpo: 2-3 frases (no máximo ~500 caracteres) que ENTREGAM a notícia: o fato principal (quem fez o quê, com o número/nome que importa) + o detalhe ou consequência mais relevante. Não é chamada pra clicar.`;

/** Um resultado pode virar DESTAQUE (notícia completa)? Precisa do texto real
 *  da matéria (sem ele, esticar o trecho = inventar) e estar dentro do corte de
 *  frescor — senão a IA gasta o destaque numa matéria que o filtro de frescor
 *  derruba depois (medido: 3 destaques escolhidos → 1 sobrou). Sem data conta
 *  como elegível (o frescor decide; sem-data costuma ser só quirk da fonte).
 *  Usada no prompt (marca ✅) e no pipeline (rebaixa pra rápida o que não passar). */
export function canBeDestaque(r: Pick<SearchResult, 'rawContent' | 'publishedDate'>, cutoffISO: string): boolean {
  if (!r.rawContent) return false;
  return !r.publishedDate || r.publishedDate >= cutoffISO;
}

/** Palavra de intenção de NOTÍCIA por idioma. */
const NEWS_WORD: Record<Locale, string> = { pt: 'notícias', en: 'news', es: 'noticias' };

/**
 * Anexa um termo de intenção de NOTÍCIA à query.
 *
 * Por quê: no índice `news` da Tavily, nomes próprios "crus" (times, pessoas,
 * empresas) casam com páginas PERENES/antigas — ex: a query "Botafogo" devolve
 * fichas de jogo de 2018/2021 ("Fluminense x Botafogo"), que o filtro de frescor
 * depois descarta → briefing vazio. Acrescentar "notícias" desloca o match pra
 * matérias recentes (medido: "Botafogo" → 0 frescos; "Botafogo notícias" → 6).
 * Em tópicos amplos ("inteligência artificial") é neutro. Idempotente: não
 * duplica se a palavra já estiver na query. */
function withNewsIntent(query: string, locale: Locale): string {
  const word = NEWS_WORD[locale];
  const re = new RegExp(`\\b${word}\\b`, 'i');
  return re.test(query) ? query : `${query} ${word}`;
}

/** Constrói as queries de busca a partir do perfil. Combina tópicos normalizados
 *  com o tema pra dar contexto, e anexa intenção de notícia (withNewsIntent). */
export function buildSearchQueries(profile: Profile, locale: Locale = 'pt'): string[] {
  const p = profileForPrompt(profile, locale);
  const queries: string[] = [];
  const push = (q: string) => {
    const withNews = withNewsIntent(q.trim(), locale);
    if (q.trim() && !queries.includes(withNews)) queries.push(withNews);
  };

  // Uma query por tópico (são os sinais mais específicos)
  for (const topico of p.topicos) push(topico);

  // Perfil ESTREITO (poucos tópicos): amplia com o `tema` amplo — a PRÓPRIA área
  // declarada do usuário, não um tema "parecido" inventado. Mais candidatos
  // coerentes sem risco de drift. Ex: 2 tópicos de eng. de software → +queries
  // "Tecnologia"/"Engenharia de software". Só pra encher até ~4 sinais.
  if (queries.length < 4) {
    for (const tema of p.tema) {
      if (queries.length >= 6) break;
      push(tema);
    }
  }

  // Se ainda não houver nada (raro), cai pro tema concatenado
  if (queries.length === 0 && p.tema.length > 0) {
    push(p.tema.join(' '));
  }

  // Cap em 6 queries pra não estourar o free tier da Tavily
  return queries.slice(0, 6);
}

export { withNewsIntent };

