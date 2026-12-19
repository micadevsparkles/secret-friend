const SPREADSHEET_ID = "1AhDS2yjv-Hn4p40lWRQLaqoVIjwmfoLNpQo2mjvKTc0";
const ADMIN_PASSWORD_PROPERTY = "ADMIN_PASSWORD";
const ADMIN_SESSION_TTL_SECONDS = 4 * 60 * 60;

function doGet(e) {
  return jsonResponse({
    success: true,
    service: "Natal",
    version: "2026-12-19-compatible",
    actions: ["getEvents", "getParticipants", "checkUser", "login", "getDashboard", "saveFirstAccess", "updateProfile"]
  });
}

function doPost(e) {
  try {
    const request = JSON.parse(e && e.postData && e.postData.contents ? e.postData.contents : "{}");
    const action = String(request.action || request.acao || "");
    // Aceita tanto {action, data:{...}} quanto o formato legado com os campos na raiz.
    const data = request.data || request.payload || request;
    let result;

    switch (action) {
      case "createEvent":
        result = createEvent(data);
        break;
      case "getEvents":
        result = getEvents();
        break;
      case "getParticipants":
        result = getParticipants(data.codigo);
        break;
      case "checkUser":
        result = checkUser(data.codigo, data.nome);
        break;
      case "login":
        result = login(data.codigo, data.nome, data.senha);
        break;
      case "getAvailableFriends":
        result = getAvailableFriends(data.codigo, data.nome);
        break;
      case "saveFirstAccess":
        result = saveFirstAccess(data);
        break;
      case "updateProfile":
        result = updateProfile(data);
        break;
      case "getDashboard":
        result = getDashboard(data.codigo, data.nome);
        break;
      case "adminLogin":
        result = adminLogin(data.password);
        break;
      case "adminLogout":
        result = adminLogout(data.adminToken);
        break;
      default:
        throw new Error("Ação não reconhecida.");
    }

    return jsonResponse({ success: true, data: result });
  } catch (error) {
    return jsonResponse({ success: false, error: error && error.message ? error.message : "Erro interno." });
  }
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doOptions(e) {
  return ContentService.createTextOutput("").setMimeType(ContentService.MimeType.JSON);
}

function getSheet(name) {
  const sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName(name);
  if (!sheet) throw new Error('A aba "' + name + '" não foi encontrada na planilha.');
  return sheet;
}

function normalizeText(value) {
  return String(value === null || value === undefined ? "" : value).trim();
}

function normalizeList(value) {
  if (Array.isArray(value)) {
    return value.map(normalizeText).filter(Boolean).join(",");
  }
  return normalizeText(value);
}

function sameKey(left, right) {
  return normalizeText(left) === normalizeText(right);
}

function firstDataRow(rows) {
  if (!rows || !rows.length) return 0;
  const first = rows[0] || [];
  const firstName = normalizeText(first[0]).toLocaleLowerCase("pt-BR");
  const firstCode = normalizeText(first[5]).toLocaleLowerCase("pt-BR");
  // Planilhas com cabeçalho começam na linha 2; sem cabeçalho, os dados começam na linha 1.
  return firstName === "nome" || firstCode === "codigo" ? 1 : 0;
}

function findParticipantRow(rows, codigo, nome) {
  for (let i = firstDataRow(rows); i < rows.length; i++) {
    if (sameKey(rows[i][5], codigo) && sameKey(rows[i][0], nome)) return i;
  }
  return -1;
}

function createEvent(data) {
  requireAdminToken(data.adminToken);

  const nomeDoEvento = normalizeText(data.nomeDoEvento);
  const codigo = normalizeText(data.codigo);
  const participantes = Array.isArray(data.participantes)
    ? data.participantes.map(normalizeText).filter(Boolean)
    : [];

  if (!nomeDoEvento || !codigo) throw new Error("Informe o nome e o código do evento.");
  if (participantes.length < 3) throw new Error("Adicione pelo menos três participantes.");

  const sheetEvento = getSheet("evento");
  const sheetSorteio = getSheet("sorteio");
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    sheetEvento.appendRow([
      data.valorMinimo || "",
      data.data || "",
      normalizeText(data.local),
      normalizeText(data.link_local),
      participantes.join(","),
      codigo,
      nomeDoEvento
    ]);

    const rows = participantes.map(function(nome) {
      return [nome, "", "", "", "", codigo];
    });
    if (rows.length) {
      sheetSorteio.getRange(sheetSorteio.getLastRow() + 1, 1, rows.length, 6).setValues(rows);
    }
  } finally {
    lock.releaseLock();
  }

  return { codigo: codigo };
}

function getEvents() {
  const data = getSheet("evento").getDataRange().getValues();
  if (!data.length) return [];

  const events = [];
  for (let i = firstDataRow(data); i < data.length; i++) {
    if (!normalizeText(data[i][5])) continue;
    events.push({
      codigo: data[i][5],
      nomeDoEvento: data[i][6]
    });
  }
  return events;
}

function getParticipants(codigo) {
  const data = getSheet("sorteio").getDataRange().getValues();
  const participants = [];

  for (let i = firstDataRow(data); i < data.length; i++) {
    if (sameKey(data[i][5], codigo) && normalizeText(data[i][0])) {
      participants.push(normalizeText(data[i][0]));
    }
  }
  return participants;
}

function checkUser(codigo, nome) {
  const rows = getSheet("sorteio").getDataRange().getValues();
  const rowIndex = findParticipantRow(rows, codigo, nome);
  if (rowIndex < 0) throw new Error("Usuário não encontrado neste evento.");

  return { isFirstAccess: normalizeText(rows[rowIndex][3]) === "" };
}

function login(codigo, nome, senha) {
  const rows = getSheet("sorteio").getDataRange().getValues();
  const rowIndex = findParticipantRow(rows, codigo, nome);
  if (rowIndex < 0) throw new Error("Usuário não encontrado.");

  if (normalizeText(rows[rowIndex][3]) !== String(senha === undefined ? "" : senha)) {
    throw new Error("Senha incorreta.");
  }
  return { success: true };
}

function getAvailableFriends(codigo, nome) {
  const rows = getSheet("sorteio").getDataRange().getValues();
  const allParticipants = [];
  const drawnParticipants = [];

  for (let i = firstDataRow(rows); i < rows.length; i++) {
    if (!sameKey(rows[i][5], codigo)) continue;
    const participantName = normalizeText(rows[i][0]);
    if (!participantName) continue;
    allParticipants.push(participantName);

    const drawnName = normalizeText(rows[i][1]);
    if (drawnName) drawnParticipants.push(drawnName);
  }

  return allParticipants.filter(function(participant) {
    return !drawnParticipants.includes(participant) && !sameKey(participant, nome);
  });
}

// Primeiro cadastro: grava senha, sugestão, lista e o sorteio inicial uma única vez.
function saveFirstAccess(data) {
  const sheet = getSheet("sorteio");
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const rows = sheet.getDataRange().getValues();
    const rowIndex = findParticipantRow(rows, data.codigo, data.nome);
    if (rowIndex < 0) throw new Error("Usuário não encontrado.");

    if (normalizeText(rows[rowIndex][3]) !== "") {
      throw new Error("Usuário já cadastrado. Use a opção de editar perfil.");
    }

    const senha = String(data.senha === undefined ? "" : data.senha);
    if (senha.length < 4 || /\s/.test(senha)) {
      throw new Error("A senha deve ter pelo menos 4 caracteres e não pode conter espaços.");
    }

    const lista = normalizeList(data.listaDePresentes);
    if (!lista) throw new Error("Adicione pelo menos um item à lista de desejos.");

    const amigoSecreto = normalizeText(data.amigoSecreto);
    if (!amigoSecreto) throw new Error("O amigo secreto não foi informado.");

    // B:E = amigoSecreto, listaDePresentes, senha, sugestaoBrincadeira.
    sheet.getRange(rowIndex + 1, 2, 1, 4).setValues([[
      amigoSecreto,
      lista,
      senha,
      normalizeText(data.sugestaoBrincadeira)
    ]]);

    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

// Edição posterior: nunca exige nem sobrescreve senha se o campo estiver vazio.
// A coluna do amigo secreto não é tocada nesta operação.
function updateProfile(data) {
  const sheet = getSheet("sorteio");
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const rows = sheet.getDataRange().getValues();
    const rowIndex = findParticipantRow(rows, data.codigo, data.nome);
    if (rowIndex < 0) throw new Error("Usuário não encontrado.");

    if (normalizeText(rows[rowIndex][3]) === "") {
      throw new Error("Conclua o primeiro acesso antes de editar o perfil.");
    }

    const hasWishlist = Object.prototype.hasOwnProperty.call(data, "listaDePresentes");
    const hasSuggestion = Object.prototype.hasOwnProperty.call(data, "sugestaoBrincadeira");
    const hasPassword = Object.prototype.hasOwnProperty.call(data, "senha");

    const lista = hasWishlist ? normalizeList(data.listaDePresentes) : normalizeText(rows[rowIndex][2]);
    if (hasWishlist && !lista) throw new Error("A lista de desejos precisa ter pelo menos um item.");

    let senha = normalizeText(rows[rowIndex][3]);
    if (hasPassword && String(data.senha) !== "") {
      senha = String(data.senha);
      if (senha.length < 4 || /\s/.test(senha)) {
        throw new Error("A senha deve ter pelo menos 4 caracteres e não pode conter espaços.");
      }
    }

    const sugestao = hasSuggestion
      ? normalizeText(data.sugestaoBrincadeira)
      : normalizeText(rows[rowIndex][4]);

    const targetRow = rowIndex + 1;
    if (hasWishlist) sheet.getRange(targetRow, 3).setValue(lista);
    if (hasPassword && String(data.senha) !== "") sheet.getRange(targetRow, 4).setValue(senha);
    if (hasSuggestion) sheet.getRange(targetRow, 5).setValue(sugestao);

    return { success: true };
  } finally {
    lock.releaseLock();
  }
}

function getDashboard(codigo, nome) {
  const eventRows = getSheet("evento").getDataRange().getValues();
  const drawRows = getSheet("sorteio").getDataRange().getValues();
  const dashboard = {};

  for (let i = firstDataRow(eventRows); i < eventRows.length; i++) {
    if (sameKey(eventRows[i][5], codigo)) {
      dashboard.evento = {
        valorMinimo: eventRows[i][0],
        data: eventRows[i][1],
        local: eventRows[i][2],
        link_local: eventRows[i][3],
        nomeDoEvento: eventRows[i][6]
      };
      break;
    }
  }

  const userRow = findParticipantRow(drawRows, codigo, nome);
  if (userRow < 0) throw new Error("Usuário não encontrado neste evento.");

  const friendName = normalizeText(drawRows[userRow][1]);
  dashboard.usuario = {
    nome: drawRows[userRow][0],
    listaDePresentes: drawRows[userRow][2],
    sugestaoBrincadeira: drawRows[userRow][4]
  };

  if (friendName) {
    const friendRow = findParticipantRow(drawRows, codigo, friendName);
    if (friendRow >= 0) {
      dashboard.amigoSecreto = {
        nome: drawRows[friendRow][0],
        listaDePresentes: drawRows[friendRow][2]
      };
    }
  }

  return dashboard;
}

// A senha fica em Script Properties; nunca deve ser publicada no frontend ou no código-fonte.
function adminLogin(password) {
  const configuredPassword = PropertiesService.getScriptProperties().getProperty(ADMIN_PASSWORD_PROPERTY);
  if (!configuredPassword) {
    throw new Error('A autenticação administrativa ainda não foi configurada em Script Properties.');
  }
  if (String(password === undefined ? "" : password) !== configuredPassword) {
    throw new Error("Senha administrativa incorreta.");
  }

  const token = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
  const tokenHash = hashAdminToken(token);
  CacheService.getScriptCache().put("admin-session-" + tokenHash, "valid", ADMIN_SESSION_TTL_SECONDS);
  return { token: token, expiresIn: ADMIN_SESSION_TTL_SECONDS };
}

function adminLogout(token) {
  const cleanToken = normalizeText(token);
  if (cleanToken) {
    CacheService.getScriptCache().remove("admin-session-" + hashAdminToken(cleanToken));
  }
  return { success: true };
}

function hashAdminToken(token) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(token),
    Utilities.Charset.UTF_8
  );
  return digest.map(function(byte) {
    const value = (byte + 256) % 256;
    return ("0" + value.toString(16)).slice(-2);
  }).join("");
}

function requireAdminToken(token) {
  const cleanToken = normalizeText(token);
  if (!cleanToken) throw new Error("Acesso administrativo não autorizado.");

  const key = "admin-session-" + hashAdminToken(cleanToken);
  if (CacheService.getScriptCache().get(key) !== "valid") {
    throw new Error("Sessão administrativa expirada. Entre novamente.");
  }
}
