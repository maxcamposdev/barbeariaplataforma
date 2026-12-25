# Barbearia — pacote inicial de sincronização central

Este pacote adiciona a fundação Supabase para estado administrativo, agenda administrativa, autenticação administrativa real e Realtime.

## O que foi alterado

- `src/lib/supabase/sync.ts`: leitura/gravação do estado central e leitura/gravação/Realtime da agenda.
- `src/app/admin/page.tsx`: carrega o estado administrativo do Supabase, mantém cache local e recebe atualizações Realtime.
- `src/components/AppointmentsModule.tsx`: carrega e persiste a agenda administrativa no Supabase e escuta mudanças remotas.
- `src/components/AdminAuthGate.tsx`: remove a senha fixa de demonstração e exige Supabase Auth + associação ativa em `barbearia_members`.
- `supabase/migrations/202612240001_sync_foundation.sql`: tabelas, RLS e publicação Realtime.

## Instalação

1. Faça backup do projeto atual e crie um commit antes de substituir arquivos.
2. No Supabase SQL Editor, execute integralmente `supabase/migrations/202612240001_sync_foundation.sql`.
3. Em Authentication > Users, crie o usuário do proprietário.
4. Copie o UUID do usuário e execute, substituindo o marcador:

```sql
insert into public.barbearia_members (user_id, role)
values ('UUID_DO_PROPRIETARIO', 'owner');
```

5. O proprietário poderá autorizar seu acesso técnico criando seu usuário em Authentication > Users e inserindo o UUID com `role='technical'`.
6. Configure o usuário técnico com senha própria e nunca compartilhe a senha do proprietário.
7. Substitua os arquivos do pacote e rode `npm run build`.

## Estado de conclusão — transparência

Este é o primeiro núcleo de sincronização, não a integração completa de produção. Ainda precisam ser migrados e testados: agendamento público (`src/app/page.tsx`), agenda do colaborador, caixa/sessões/movimentos (`CashRegisterModule.tsx`), Linha do Tempo, notificações existentes, clientes, produtos/estoque, serviços, clube/assinaturas e fluxos de pagamento. Esses módulos não devem ser anunciados como sincronizados até a migração e os testes PC/celular.

O snapshot administrativo é um documento JSON central; alterações simultâneas no mesmo documento podem competir (última gravação vence). Para uso comercial com vários operadores simultâneos, os domínios financeiros e operacionais devem ser normalizados em tabelas próprias e protegidos por operações transacionais/idempotentes antes da entrada em produção.
