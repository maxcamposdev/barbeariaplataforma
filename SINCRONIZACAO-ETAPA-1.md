# Integração — etapa 1: reconciliação do banco

Esta etapa corrige a incompatibilidade de `barbearia_members` entre as migrações 001 e 002 e remove políticas RLS antigas permissivas que, por serem permissivas, poderiam se combinar com as políticas novas.

Ordem de aplicação em um projeto Supabase NOVO:
1. `202612240001_sync_foundation.sql`
2. `202612240002_operational_sync.sql`
3. `202612240003_reconcile_members_and_legacy_policies.sql`

Antes de aplicar em um banco já utilizado, faça backup e confira as tabelas existentes. A migração 003 não apaga linhas, mas altera constraints e políticas.

## Limitação importante
Isto ainda NÃO completa a sincronização do frontend. O `admin/page.tsx` continua usando `barbearia_app_state` como snapshot global; `AppointmentsModule` e os outros componentes ainda não foram migrados integralmente para as tabelas `barber_*`. Snapshot global também não resolve concorrência. Não anunciar como produção sincronizada após aplicar apenas estas migrações.

Próxima implementação de frontend necessária:
- booking público por RPC/Edge Function com validação de disponibilidade no servidor;
- agenda administrativa e colaborador usando `barber_appointments`/`barber_schedule_blocks`;
- Caixa e fechamento de comanda por RPC transacional idempotente;
- clientes, catálogo, estoque, clube, notificações e dashboard usando tabelas normalizadas;
- remover gravações locais como fonte de verdade; manter apenas cache offline.
