# Integração do Google Apps Script

O fonte do backend agora está versionado em `Code.gs`. Para publicar as alterações, copie o conteúdo desse arquivo para o projeto Apps Script que atende ao endpoint configurado em `script.js` e implante uma nova versão do Web App.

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

## Publicação e testes

1. Atualize o arquivo `Code.gs` no projeto Apps Script que está vinculado à planilha.
2. Configure a propriedade `ADMIN_PASSWORD`.
3. Implante uma nova versão do Web App mantendo o acesso necessário para o site chamar o endpoint.
4. Confirme no navegador o primeiro cadastro, edição de sugestão, edição da lista de desejos, troca opcional de senha e logout administrativo.

O repositório não tem acesso de publicação ao projeto Apps Script; os passos acima ainda precisam ser executados no editor do Google Apps Script.