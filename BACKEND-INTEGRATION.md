# Integração do backend Google Apps Script

O frontend estático chama um endpoint publicado do Google Apps Script. O código-fonte desse projeto Apps Script não está neste repositório; portanto, a autenticação administrativa abaixo exige uma alteração e publicação separada no Apps Script.

## Acesso administrativo único

A rota administrativa do site é `/adm/`. O ícone de configurações foi removido da página pública. A senha geral **não pode ser gravada no HTML, JavaScript, repositório ou variável pública**, pois qualquer visitante pode inspecionar esses arquivos.

Configure a senha administrativa no servidor, em Script Properties do Apps Script, sob uma chave privada como `ADMIN_PASSWORD`, acessível apenas a quem administra o projeto. Não coloque o valor da senha em commit. Para produção, aplique limite de tentativas/atraso progressivo e monitore falhas de autenticação.

O frontend chama:

```json
{"action":"adminLogin","data":{"password":"<senha digitada pelo administrador>"}}
```

O backend só deve responder sucesso após comparar a senha com o segredo privado do servidor e emitir um token aleatório, limitado por tempo e revogável:

```json
{"success":true,"data":{"token":"<token opaco aleatório>"}}
```

O token fica apenas em memória na página de administração e é enviado como `adminToken` nas ações administrativas. O endpoint precisa validar esse token no servidor em **todas** as operações que alterem dados, inclusive `createEvent`, edição e exclusão. Nunca confie em uma verificação feita apenas no navegador ou na rota `/adm/`.

O token deve expirar (por exemplo, após algumas horas), ser revogável no logout e ser invalidado quando o segredo administrativo for alterado. Não retorne o segredo original ao frontend. Respostas de login inválidas não devem revelar se a senha está correta ou se o usuário existe.

## Importante antes de ativar

Até publicar essas alterações no Apps Script, a tela `/adm/` exibirá uma mensagem de que a autenticação do servidor não está disponível e não permitirá a criação de eventos pelo fluxo normal. Isso é intencional: o login não deve ser falsificável no cliente. O backend atual também precisa rejeitar chamadas diretas a `createEvent` sem um token administrativo válido; remover o botão ou esconder uma seção não protege a planilha.

## Sessão de participantes

Hoje, `auth.js` guarda apenas identificação do participante em `localStorage`; a senha não é persistida. Para manter participantes autenticados entre visitas, o backend precisa emitir, validar, expirar e revogar tokens de sessão de participante, exigindo-os em toda leitura/alteração de dados privados.

## Google Maps

O frontend extrai coordenadas de links completos do Google Maps quando presentes em parâmetros como `q`, `query`, `ll`, `center`, `destination`, `@latitude,longitude` ou `!3dLAT!4dLNG`. Links curtos são abertos pelo botão original e usam o endereço do evento como alternativa para o iframe.
