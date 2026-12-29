# Ajustes de mensalidade e agenda

O ADMIN abre **Editar valor, vencimento e aulas** nas fichas **Sem lançamento**.
Mensalidades existentes oferecem o mesmo editor pelo detalhe do pagamento.
A tela usa o cadastro e o período selecionados, compartilhados com o site.

Valor, dia de vencimento e forma de pagamento passam a valer a partir do mês
selecionado. O servidor usa esse padrão nos meses sem lançamento até a
próxima alteração. Meses anteriores e outros lançamentos são preservados.

- **Salvar previsão** guarda o padrão sem criar pendência.
- **Lançar mensalidade** guarda o padrão e cria uma única pendência no mês
  selecionado.
- **Salvar mensalidade** atualiza a mensalidade selecionada e o padrão dos
  próximos meses, preservando a situação do recebimento.
- **Salvar horário padrão** ajusta os dias e horário recorrentes da agenda.
- **Aplicar aulas neste mês** pede confirmação para ajustar ou criar aulas do
  período a partir de hoje. O histórico fica sob as regras do servidor.

Confirmar ou cancelar o recebimento continua nas ações do detalhe de pagamento.

## Contrato compartilhado

`GET /api/mobile/v1/admin/finance/editor` recebe `studentId`, `year` e `month`.
Retorna o editor com `version` opaca, `kind=FORECAST|PAYMENT`, valor, vencimento,
forma de pagamento e agenda opcional com versão própria, horário, dias da semana,
quantidade de aulas e permissão de edição. Dias vão de 0, domingo, a 6, sábado.

`POST` recebe o período, a versão e `action=FORECAST|CREATE|UPDATE`, com valor em
centavos de 1 a 99.999.999, vencimento de 1 a 31 e uma forma entre `PIX`,
`CREDIT_CARD`, `DEBIT_CARD`, `CASH` e `OTHER`. Para `action=AGENDA`, recebe a versão
da agenda, `time=HH:mm`, `weekdays` e `applyMonth`.

O app confirma as escritas e bloqueia chamadas repetidas durante a mesma
confirmação. Após erro ou conflito, exige nova leitura antes de outro envio.
Resposta incerta nunca é repetida automaticamente. Depois de sucesso, atualiza
o editor e invalida financeiro, detalhe de pagamento, agenda, candidatos à
abertura e os outros meses em cache do mesmo aluno.

O backend deve disponibilizar esse endpoint antes da distribuição. Servidor
antigo com HTTP 404 ou 405 mostra indisponibilidade do editor, preservando as
demais operações. Este código, sozinho, não publica uma versão nas lojas.

## Verificação

Os testes do editor cobrem o aviso de vigência, confirmação, lançamento único, preservação da
situação de pagamento, versão da agenda, domingo, conflito, envio duplo e
servidor antigo. Os testes do cliente verificam a rota e o corpo exato enviado.
