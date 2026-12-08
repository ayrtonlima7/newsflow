import { NextRequest, NextResponse, after } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { runDeliveryPipeline } from '@/src/lib/delivery';
import type { Profile } from '@/src/lib/types';
import { normalizeFrequencia } from '@/src/lib/onboarding-options';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 180;

const SP_OFFSET_HOURS = -3;

function spHourNow(now: Date): number {
  return (now.getUTCHours() + SP_OFFSET_HOURS + 24) % 24;
}

/** Extrai a hora cheia de um horário em qualquer formato comum:
 *  "08:00", "8:00", "08", "8", "8h", "20:30" (MM ignorado). */
function parseHorario(horario: string): number | null {
  const m = horario.trim().match(/^(\d{1,2})(?::\d{2})?\s*h?$/i);
  if (!m) return null;
  const h = Number(m[1]);
  return h >= 0 && h <= 23 ? h : null;
}

/** Data-calendário SP (YYYY-MM-DD) de um instante. SP = UTC-3. */
function spDateString(d: Date): string {
  const sp = new Date(d.getTime() + SP_OFFSET_HOURS * 3600_000);
  return sp.toISOString().split('T')[0];
}

/**
 * Já entregou nesta "janela" da frequência? Idempotência por período, não por
 * "X horas desde o último envio" — assim um teste manual ontem NÃO bloqueia o
 * agendado de hoje.
 *
 * - Diária: bloqueia se já entregou no MESMO dia-calendário SP.
 * - 3 dias / semanal: janela deslizante com folga (2.5d / 6d) pra absorver drift,
 *   mas sem barrar o ciclo seguinte (ex: semanal toda sexta 06:00 = exatamente 7d).
 */
function alreadyDeliveredThisPeriod(
  frequencia: string,
  lastDeliveredAt: string,
  now: Date,
): boolean {
  const slug = normalizeFrequencia(frequencia);
  const last = new Date(lastDeliveredAt);

  // Diária → comparação de dia-calendário
  if (slug === 'daily') {
    return spDateString(last) === spDateString(now);
  }

  // 3 dias / semanal → janela deslizante com folga
  const diffDays = (now.getTime() - last.getTime()) / (24 * 3600_000);
  if (slug === 'weekly') return diffDays < 6;
  return diffDays < 2.5; // every3days
}

type ProfileRow = Profile & {
  user_id: string;
  is_active: boolean;
  last_delivered_at: string | null;
};

function isDue(
  profile: ProfileRow,
  now: Date,
): { due: true } | { due: false; reason: string } {
  if (!profile.is_active) return { due: false, reason: 'inativo' };

  const targetHour = parseHorario(profile.horario);
  if (targetHour === null) {
    return { due: false, reason: `horário inválido: "${profile.horario}"` };
  }

  // O cron (cron-job.org) roda a cada 30min, então a hora-alvo é sempre captada.
  // NUNCA adiantamos a entrega: disparamos na hora-alvo ou, no máximo, 1h DEPOIS
  // (caso a rodada da hora-alvo tenha sido perdida). A idempotência por período
  // impede duplicata. (Havia um `+1` que adiantava 1h — entregava o email de 7h
  // às 6h; removido.)
  const currentSpHour = spHourNow(now);
  const tolerantHours = [
    currentSpHour, // na hora-alvo
    (currentSpHour + 24 - 1) % 24, // 1h atrasado (rodada anterior perdida)
  ];
  if (!tolerantHours.includes(targetHour)) {
    return {
      due: false,
      reason: `hora SP atual ${currentSpHour}h, alvo do usuário ${targetHour}h (janela ${tolerantHours.join('/')}h)`,
    };
  }

  // Idempotência por período (não por "X horas") — teste manual ontem não
  // bloqueia o agendado de hoje. Protege contra cron disparar 2x na mesma janela.
  if (
    profile.last_delivered_at &&
    alreadyDeliveredThisPeriod(profile.frequencia, profile.last_delivered_at, now)
  ) {
    return {
      due: false,
      reason: `já entregue nesta janela (última: ${profile.last_delivered_at})`,
    };
  }

  return { due: true };
}

type DeliveryResultSummary = {
  user_id: string;
  status: string;
  reason?: string;
  delivery_id?: string | null;
  items?: number;
  cost_brl?: number;
  error?: string;
};

/** Processa (isDue → pipeline) cada perfil. Usado tanto no modo síncrono (debug)
 *  quanto no background (after) do cron agendado. */
async function processDeliveries(
  supabase: ReturnType<typeof createAdminClient>,
  profiles: ProfileRow[],
  now: Date,
  opts: { dryRun: boolean; ignoreSchedule: boolean },
): Promise<DeliveryResultSummary[]> {
  const results: DeliveryResultSummary[] = [];

  for (const profile of profiles) {
    if (!opts.ignoreSchedule) {
      const due = isDue(profile, now);
      if (!due.due) {
        results.push({ user_id: profile.user_id, status: 'skipped', reason: due.reason });
        continue;
      }
    }

    const { data: userData, error: uErr } = await supabase.auth.admin.getUserById(
      profile.user_id,
    );
    if (uErr || !userData.user?.email) {
      results.push({
        user_id: profile.user_id,
        status: 'failed',
        reason: 'usuário/email não encontrado em auth',
      });
      continue;
    }

    const result = await runDeliveryPipeline(
      {
        userId: profile.user_id,
        email: userData.user.email,
        profile: {
          nome: profile.nome ?? '',
          tema: profile.tema ?? [],
          contexto: profile.contexto ?? [],
          descricao_livre: profile.descricao_livre ?? '',
          objetivo: profile.objetivo ?? [],
          topicos: profile.topicos ?? [],
          topicos_busca: profile.topicos_busca ?? undefined,
          dominios_busca: profile.dominios_busca ?? undefined,
          referencias: profile.referencias ?? [],
          ignorar: profile.ignorar ?? [],
          frequencia: profile.frequencia ?? '',
          estilo_leitura: profile.estilo_leitura ?? undefined,
          horario: profile.horario ?? '8h',
          delivery_email: profile.delivery_email ?? undefined,
          idioma: profile.idioma ?? 'pt',
        },
      },
      // force=1 também pula o gate de assinatura (pra admin testar)
      { dryRun: opts.dryRun, skipGate: opts.ignoreSchedule },
    );

    results.push({
      user_id: profile.user_id,
      status: result.status,
      delivery_id: result.deliveryId,
      items: result.itemsCount,
      cost_brl: result.costBrl,
      error: result.error,
    });
  }

  return results;
}

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { error: 'CRON_SECRET não configurado' },
      { status: 500 },
    );
  }

  const auth = req.headers.get('authorization');
  if (auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const dryRun = req.nextUrl.searchParams.get('dry') === '1';
  const forceUserId = req.nextUrl.searchParams.get('user_id');
  const ignoreSchedule = req.nextUrl.searchParams.get('force') === '1';

  const supabase = createAdminClient();
  const now = new Date();

  let query = supabase.from('profiles').select('*').eq('is_active', true);
  if (forceUserId) query = query.eq('user_id', forceUserId);

  const { data: profiles, error: pErr } = await query;
  if (pErr) {
    return NextResponse.json({ error: pErr.message }, { status: 500 });
  }

  const dueProfiles = (profiles ?? []) as ProfileRow[];
  const isManual = dryRun || ignoreSchedule || !!forceUserId;

  // Cron AGENDADO (sem flags): responde JÁ (202) e processa em BACKGROUND (after).
  // O cron-job.org tem timeout de 30s e cada curadoria leva ~30-40s — processar
  // síncrono fazia ele marcar "falha" mesmo com o email saindo (a função Vercel
  // segue até maxDuration). Responder rápido mata o falso-negativo e evita
  // retry/duplicata. Testes manuais (dry/force/user_id) seguem SÍNCRONOS pra
  // mostrar os resultados detalhados.
  if (!isManual) {
    after(async () => {
      try {
        const results = await processDeliveries(supabase, dueProfiles, now, {
          dryRun,
          ignoreSchedule,
        });
        const sent = results.filter((r) => r.status === 'sent').length;
        const skipped = results.filter((r) => r.status.startsWith('skipped')).length;
        const failed = results.filter((r) => r.status === 'failed').length;
        console.log(
          `[cron] background done | processed=${results.length} sent=${sent} skipped=${skipped} failed=${failed}`,
        );
      } catch (e) {
        console.error('[cron] background error:', e);
      }
    });
    return NextResponse.json(
      {
        status: 'accepted',
        timestamp: now.toISOString(),
        sp_hour: spHourNow(now),
        candidates: dueProfiles.length,
        note: 'processando em background (after) — resultados nos logs',
      },
      { status: 202 },
    );
  }

  // Manual/debug → síncrono, retorna os resultados detalhados.
  const results = await processDeliveries(supabase, dueProfiles, now, { dryRun, ignoreSchedule });
  return NextResponse.json({
    timestamp: now.toISOString(),
    sp_hour: spHourNow(now),
    dry_run: dryRun,
    force_user_id: forceUserId,
    ignore_schedule: ignoreSchedule,
    processed: results.length,
    sent: results.filter((r) => r.status === 'sent').length,
    skipped: results.filter((r) => r.status === 'skipped' || r.status === 'skipped_empty').length,
    failed: results.filter((r) => r.status === 'failed').length,
    results,
  });
}
