# Acesso técnico — arquitetura definida

## Papéis

- `owner`: propriedade do espaço, administração de membros e controle total.
- `technical`: administrador técnico operacional total; pode administrar agenda, clientes, catálogo, estoque, caixa, movimentos, comissões, vales/compras, vendas, assinaturas, snapshot legado e consultar auditoria.
- `admin`: gestão operacional conforme as policies do produto.
- `barber` / `collaborator`: acesso restrito ao próprio escopo.
- `client`: acesso aos próprios dados e fluxos públicos autorizados.

## Limite de segurança do papel technical

O técnico NÃO pode:
- criar, desativar, excluir ou promover membros;
- conceder/revogar acesso de proprietário ou outros técnicos;
- editar ou apagar registros de auditoria;
- alterar credenciais ou identidade do proprietário.

O proprietário continua sendo a autoridade máxima e pode revogar o vínculo técnico.

## Instalação

A migração `202612240006_technical_admin_access.sql` depende das migrações 001–005 aplicadas com sucesso. Ela não cria automaticamente o usuário técnico nem concede acesso a uma conta sem vínculo. O proprietário deve criar o usuário no Supabase Auth e inserir o UUID real em `barbearia_members` com `role='technical'` e `active=true`.

Não executar a migração até confirmar que 001–005 foram aplicadas. O build do frontend não comprova que as policies foram instaladas.

## Estado da plataforma

Esta migração define somente o nível de acesso técnico. Ela NÃO conclui a integração frontend de agenda, caixa, produtos, estoque, Clube ou relatórios. Esses módulos ainda exigem migração de leitura/gravação para tabelas normalizadas e testes transacionais entre dispositivos.
