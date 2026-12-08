-- NewsFlow AI — preferência de leitura: notícia COMPLETA ou RESUMO (fase 2)
-- Aplicação: cole no SQL Editor do Supabase e rode.
--
-- `estilo_leitura` guarda um slug estável (o rótulo é traduzido no código,
-- `onboarding-options.ts`):
--   'completo' → edição com DESTAQUES (as notícias principais contadas por
--                inteiro) + rápidas. É o padrão do produto.
--   'resumo'   → toda a edição em resumos curtos (2-3 frases por notícia).
--                Só vale pra quem ESCOLHE isso no onboarding/configurações.
--
-- Default 'completo': quem já existe passa a receber a notícia completa sem
-- backfill — resumo é sempre escolha explícita da pessoa.
--
-- Ordem de deploy: o código grava esta coluna num update SEPARADO e tolerante
-- a falha (depois do save do perfil), e lê via select('*'). Então subir o
-- código antes da migration não quebra o onboarding — só a escolha "resumo"
-- não é salva até a migration rodar. Mesmo assim: rode esta migration ANTES.

alter table public.profiles
  add column if not exists estilo_leitura text not null default 'completo';

alter table public.profiles
  drop constraint if exists profiles_estilo_leitura_check;
alter table public.profiles
  add constraint profiles_estilo_leitura_check
  check (estilo_leitura in ('completo', 'resumo'));
