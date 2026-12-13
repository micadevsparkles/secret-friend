# Integração pendente do Google Apps Script

O frontend deste repositório chama um endpoint publicado do Google Apps Script, mas o código-fonte do projeto Apps Script não está versionado aqui. As duas funções abaixo não podem ser concluídas com segurança apenas no navegador.

## Sessão persistente de participante

Hoje, `auth.js` guarda somente `nome`, `codigo` e `eventoNome` em `localStorage`. A senha não é persistida. Para manter a pessoa autenticada depois de fechar e reabrir o navegador, o backend precisa:

1. No `login`, emitir um token aleatório forte, com expiração, e devolver apenas o token ao frontend.
2. Armazenar no servidor somente o hash do token, associado ao evento/participante e à expiração.
3. Implementar validação e revogação de sessão no servidor.
4. Exigir o token em todas as ações que leem ou alteram dados privados do participante, inclusive dashboard e atualização de perfil.
5. Revogar o token no logout e invalidar sessões ao trocar senha, quando apropriado.

O frontend poderá guardar esse token no navegador. Não se deve substituir o token por senha, nem considerar nome/código ou um token criado no cliente como prova de autenticação.

## Acesso administrativo

Atualmente, a tela de configurações chama `createEvent` sem autenticação administrativa; `editEvent` não está implementada no frontend. Para proteger a administração, o Apps Script precisa implementar autenticação separada de participante, emitir uma sessão/token com papel administrativo e validar esse papel dentro de cada ação administrativa (`createEvent`, atualização/edição e exclusão, caso exista). Uma senha ou verificação somente no JavaScript não protege a planilha, pois pode ser contornada.

A senha administrativa deve ficar em configuração do servidor (por exemplo, Script Properties) ou em uma tabela de administradores com verificação adequada, nunca embutida no HTML/JavaScript.

## Google Maps

O frontend agora extrai coordenadas de links completos do Google Maps quando aparecem em parâmetros como `q`, `query`, `ll`, `center`, `destination`, em `@latitude,longitude` ou em `!3dLAT!4dLNG`. Links curtos (`maps.app.goo.gl`) não expõem coordenadas na URL e não são expandidos pelo navegador; para o iframe, o campo de endereço/local do evento continua sendo o fallback. O botão de abrir localização preserva o link original validado.

## O que falta para fechar a integração

Para habilitar sessão persistente e administração protegida, é necessário editar e publicar o projeto Apps Script que atende ao endpoint configurado em `script.js`, além de testar as ações contra a planilha real. Esse fonte não está presente neste repositório, então essas duas funcionalidades permanecem explicitamente pendentes.
