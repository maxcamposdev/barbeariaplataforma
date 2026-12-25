# Etapa 2 — RPC de agendamento público

Adiciona a função `create_public_barber_appointment`, que:
- valida cliente, telefone, serviço ativo e colaborador ativo;
- calcula o fim do atendimento no banco;
- verifica bloqueios de agenda;
- reutiliza cliente pelo WhatsApp;
- grava a reserva com chave idempotente;
- trata colisão simultânea de horário pela constraint de exclusão.

Pré-requisitos: migrações 001, 002 e 003 aplicadas e catálogo `barber_services`/membros barbeiros populados.

A função é uma base de backend, NÃO conclui a integração da tela pública. A tela `src/app/page.tsx` ainda precisa chamar `supabase.rpc('create_public_barber_appointment', ...)`, obter UUIDs reais de serviços e colaboradores, e apresentar os horários retornados por uma consulta de disponibilidade. Não anunciar a agenda como sincronizada até essa alteração e os testes estarem concluídos.

A função pública não disponibiliza leitura irrestrita de clientes nem permite INSERT anônimo direto na tabela.
