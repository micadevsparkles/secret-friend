# Integração do Google Apps Script

O backend de referência está em `Code.gs`. Esta revisão mantém a planilha existente: aba `evento` (colunas A:G) e aba `sorteio` (colunas A:F). Não cria abas, não renomeia colunas e não move dados. Para ativar o backend atualizado, copie o conteúdo de `Code.gs` para o projeto Apps Script Natal vinculado à planilha e implante uma nova versão do Web App usando a mesma URL `/exec` já configurada em `script.js`.

## Correção do salvamento do perfil

O banco usa a aba `sorteio` com as colunas:
1. A: `nome`
2. B: `amigoSecreto`
3. C: `listaDePresentes`
4. D: `senha`
5. E: `sugestaoBrincadeira`
6. F: `codigo`

O cadastro inicial continua usando `saveFirstAccess` e grava as colunas B:E uma única vez. A edição posterior usa agora `updateProfile`, que atualiza somente C, D (somente se uma nova senha foi informada) e E. A coluna B, que contém o sorteio, não é alterada. `getDashboard` agora devolve também `usuario.sugestaoBrincadeira`, para preencher o formulário de edição com o valor que já está salvo.

## Configuração da senha administrativa

No editor do Apps Script, abra **Configurações do projeto → Propriedades do script** e crie a propriedade:

- Nome: `ADMIN_PASSWORD`
- Valor: defina a senha administrativa escolhida.

O valor não é incluído no repositório nem enviado ao navegador. O backend implementa `adminLogin`, emite um token aleatório de quatro horas e exige esse token em toda criação de evento. O logout revoga o token no cache.

## Compatibilidade e diagnóstico do acesso

- `doPost` aceita tanto o envelope `{ action, data }` quanto payloads antigos com os campos no nível raiz.
- O frontend aceita respostas no envelope `{ success: true, data }` e respostas JSON diretas de versões anteriores do GAS.
- A leitura das abas `evento` e `sorteio` identifica o cabeçalho quando presente e também funciona se a primeira linha já for um registro.
- `doGet` fornece uma resposta JSON simples para confirmar que a implantação ativa é o serviço Natal.
- A ação `getEvents` continua lendo o código do evento na coluna F e o nome do evento na coluna G da aba `evento`; participantes seguem na aba `sorteio`, colunas A:F.

## Publicação e testes

1. Atualize o arquivo `Code.gs` no projeto Apps Script que está vinculado à planilha.
2. Configure a propriedade `ADMIN_PASSWORD`.
3. Implante uma nova versão do Web App mantendo o acesso necessário para o site chamar o endpoint.
4. Confirme no navegador o primeiro cadastro, edição de sugestão, edição da lista de desejos, troca opcional de senha e logout administrativo.

O repositório não tem acesso de publicação ao projeto Apps Script; os passos acima ainda precisam ser executados no editor do Google Apps Script.