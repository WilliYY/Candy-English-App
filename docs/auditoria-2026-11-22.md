# Correções da auditoria de 22/11/2026

## Financeiro e agenda

A tentativa de gasto conserva o payload e a chave de operação desde a confirmação. Edição, unidade, período e saída da tela ficam bloqueados durante envio ou resultado incerto. Repetir consulta a mesma operação; uma resposta de validação definitiva libera a correção do formulário. Falhas de atualização da listagem preservam o formulário.

Financeiro, gastos e agenda permitem selecionar 2026–2100. Na agenda, trocar o ano redefine a data selecionada no mesmo mês. O Financeiro oferece abertura explícita de mensalidade ausente, consultando candidatos paginados em `/api/mobile/v1/admin/finance/periods`. O servidor calcula valores e valida plano, conta e competência. A confirmação não registra recebimento. A idempotência aluno/competência impede duplicação inclusive após perda da resposta. O backend deve ser atualizado antes de distribuir o aplicativo.

## Mensagens

O rascunho é descartado ao trocar de conversa. Falhas de leitura aparecem com nova tentativa e bloqueiam envio até recuperar o histórico. O chat recebe as últimas mensagens e permite carregar anteriores com `nextBefore`, preservando o par aluno/teacher e removendo duplicatas. O novo método solicita `pagination=1`; o método antigo continua sem opt-in e recebe o envelope exato `{ok,messages}`, preservando os validadores estritos dos binários instalados. O DTO antigo sem cursor também é aceito pelo cliente novo. A Catty já possui erro e nova tentativa sem apagar mensagens carregadas; o backend distingue histórico vazio de indisponível.

## Arquivos privados e sessão

A limpeza faz uma segunda tentativa somente dos grupos que falharam. O log contém apenas identificador fixo, número da tentativa e quantidade de falhas, sem caminhos, nomes ou conteúdo do erro privado. Falha persistente não preserva credenciais: o logout invalida a sessão e remove tokens. Um novo login aguarda a limpeza e repete a limpeza antes de trocar de conta; não autentica enquanto ela falhar.

As cópias otimizadas de avatar ficam no diretório privado enumerável
`protected-avatar-uploads`. A limpeza reencontra os arquivos mesmo após
reiniciar o processo, sem depender de um Set de URIs em memória. O logout
aguarda otimizações em andamento antes de remover o diretório; uma seleção
antiga não pode devolver uma foto preparada após a sessão ser encerrada.
A remoção individual aceita somente os nomes de temporários desse diretório,
preservando o arquivo original escolhido pelo usuário.

O aplicativo não pode garantir exclusão enquanto o sistema operacional recusar a operação. Nesse caso o novo login fica bloqueado e a falha é comunicada. Nenhum log de diagnóstico deve incluir arquivos ou informações pessoais.

## Dependências e instalação

O SDK permanece Expo 57. O lockfile atualiza faixas compatíveis, incluindo Zod
4.6.7, Node Forge 1.4.3 e patches oficiais dos módulos nativos indicados por
`expo install --check` para Expo 57.0.33.

As resoluções adicionais são restritas aos consumidores revisados:

- `@expo/metro@56.0.2`: os 14 membros da família Metro ficam em 0.84.6,
  na mesma linha 0.84. Essa versão upstream remove o leitor `image-size` antigo.
- `@expo/fingerprint@0.20.16`: usa Minimatch 11.0.9. O consumidor real foi
  confrontado com caminhos, negação e propriedades do construtor.
- `query-string@7.1.3`: usa o decoder upstream 0.5.1 corrigido. Como o decoder
  oferece ESM, uma única linha do consumidor CommonJS passa a ler seu export
  `default`. O algoritmo do decoder permanece integralmente upstream.

`scripts/patch-query-string-decoder.mjs` roda em `postinstall` no `npm ci`
normal, inclusive em CI e EAS. Confere versões, URL oficial e integridade do
lockfile, além dos SHA-256 conhecidos da fonte original e adaptada. Só altera
a fonte original exata; uma segunda execução preserva a adaptação existente.
Fonte ou origem divergente interrompe a instalação. O script também confere
links normais com Unicode, espaços, listas, flags, URL e serialização.

Os hashes oficiais da fonte de `query-string` 7.1.3 são
`caa3f2c8b45dfe1e91db22ae10743af68de8d96f26515132bb52485ec0f037fa`
(original) e
`efb139e9b99e952f35ef682b35ea5de302aa74926b84d1e47446997e0273a0be`
(adaptada). A comparação foi feita contra o tarball oficial com integridade
SHA-512 validada.

Após instalar com `--ignore-scripts`, execute `npm run patch:dependency-compat`.
`npm run test:dependency-compat` testa o patch numa cópia temporária: ausência,
aplicação, repetição, adulteração e origem inesperada. Os testes não alteram a
instalação real. Node.js 22.13 ou superior é obrigatório.

Quando houver uma atualização oficial compatível do consumidor, remova a
adaptação, seus scripts e overrides somente após repetir instalação limpa,
auditoria, testes de links, Jest, typecheck, lint, verificação Expo e exportação
Android com Hermes. Uma atualização de SDK exige revisar as resoluções em
conjunto. Não use `npm audit fix --force` nem desative as verificações para
contornar uma divergência.

Referências primárias: [decoder 0.5.1](https://github.com/SamVerschueren/decode-uri-component/releases/tag/v0.5.1),
[advisory do decoder](https://github.com/advisories/GHSA-qr28-fpjm-wq7f),
[Metro](https://github.com/facebook/metro) e
[orientação oficial do Expo](https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/).

## Validação

A CI está configurada para compilar o commit atual em x86_64 com assinatura
descartável, testar a tela de login no emulador sem credenciais e guardar
evidências em artefato, sem publicar na loja; o APK histórico fica restrito ao
modo manual.

Regressões cobrem gasto atrasado e resposta perdida, troca de destinatário, erro/retry, mensagem 201 e paginação, abertura de janeiro de 2027 e limpeza com falha simulada. Os resultados de execução ficam em `D:/Codex-outputs/candy-english/2026-11-22-native-fixes`. Não houve acesso a dados reais, build de loja ou publicação nesta tarefa.
