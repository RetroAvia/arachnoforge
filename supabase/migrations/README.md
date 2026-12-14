# Supabase Migrations — ArachnoForge

Le migrazioni SQL sono ordinate cronologicamente per supportare sia l'esecuzione manuale idempotente nel SQL Editor sia `supabase db push`:

| Ordine | File | Scopo |
|---|---|---|
| 1 | `20260101000001_rls_user_data.sql` | Vincoli, FK e Row Level Security su `public.user_data`. |
| 2 | `20260101000002_suit_telemetry_schema.sql` | Tabelle biometriche isolate (`suit_biometrics`, `cadet_subjective_logs`, `karen_briefings`). |
| 3 | `20260101000003_suit_telemetry_schema_v2_subjective_metrics.sql` | Metriche soggettive v2 (`focus_level`, `energy_level`, `stress_level`, `muscle_soreness`). |
| 4 | `20260101000004_suit_telemetry_schema_v3_daily_brain.sql` | Colonne `directives` e supporto Daily Brain su `karen_briefings`. |
| 5 | `20260101000005_suit_telemetry_schema_v4_regen_limit.sql` | Contatore `regen_count` su `karen_briefings`. |
| 6 | `20260101000006_suit_telemetry_schema_v5_error_logs.sql` | Tabella `client_error_logs` per diagnostica errori lato client. |
| 7 | `20260101000007_user_data_v6_optimistic_locking.sql` | Colonna/trigger `updated_at` per optimistic locking su `user_data`. |
| 8 | `20260101000008_karen_ai_usage_v7_quiz_rate_limit.sql` | Tabella `karen_ai_usage` e RPC `bump_karen_quiz_usage`. |
| 9 | `20260101000009_karen_v8_governance.sql` | Governance unificata (`bump_karen_usage`) e cache settimanale `karen_weekly`. |
