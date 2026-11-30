-- 0094 · Tappe dell'imbuto anonimo (30/11/2026, sessione ONBOARDING MISURA ANONIMA).
-- NON applicata: la lancia Simone (`supabase db push --linked`, dal worktree del ramo misura-anonima-tappe-30-11),
-- poi `supabase functions deploy track-landing`. Richiede che la 0093 sia già applicata (stessa tabella).
--
-- COSA. Allarga SOLO l'elenco chiuso degli eventi di uso_counters con tre tappe: primo_elemento (1° elemento posato),
-- primo_musicista (1° musicista/postazione/voce), progetto_attivato (3° elemento). Stessa forma di prima:
-- giorno × evento × lingua × dispositivo × account. Nessun identificativo, nessuna riga per persona, nessuna policy.
-- Righe massime per giorno: 7 × 6 × 2 × 2 = 168.
-- Rollback: rimettere il CHECK della 0093 (dopo aver cancellato le righe delle tre tappe nuove).

alter table public.uso_counters drop constraint if exists uso_counters_shape;
alter table public.uso_counters
  add constraint uso_counters_shape
    check (
      event in ('editor_aperto', 'pdf_esportato', 'png_esportato', 'progetto_condiviso',
                'primo_elemento', 'primo_musicista', 'progetto_attivato')
      and lang in ('it', 'en', 'de', 'fr', 'es', 'altro')
      and device in ('telefono', 'computer')
      and account in ('si', 'no')
      and count >= 0
    );
