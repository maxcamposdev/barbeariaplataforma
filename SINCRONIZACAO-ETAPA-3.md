# Etapa 3 — permissões de cadastro de clientes

A migração 002 criava `barber_clients_staff_all`, permitindo que qualquer perfil reconhecido como equipe — inclusive `technical` — executasse INSERT, UPDATE e DELETE em cadastros de clientes. Isso contrariava o modelo de suporte técnico somente leitura descrito no README.

Esta migração substitui essa política por:
- leitura para equipe autenticada (inclui suporte técnico);
- escrita apenas para owner/admin;
- leitura do próprio cadastro pelo cliente autenticado.

Pré-requisito: aplicar as migrações 001, 002, 003 e 004, depois esta migração 005. Não executar em banco antes de confirmar que as migrações anteriores foram aplicadas com sucesso. A migração não apaga registros.

Esta etapa corrige uma permissão do banco; não integra ainda o frontend de clientes nem conclui a sincronização geral.
