// Endpoint do Google Apps Script usado pelo projeto.
const API_URL = "https://script.google.com/macros/s/AKfycbzmWlfF29MI06xJlZ_-m8LFTKGlYw95cwPsNmxR8f8DjXWV6LvHIQ62QNgxAkynxB6K/exec";
const isAdminRoute = /\/adm\/?$/.test(window.location.pathname);
let adminSessionToken = "";

let participantesArray = [];
let wishesArray = [];
let editWishesArray = [];
let currentEventCode = "";
let currentEventName = "";
let currentUser = "";
let friendDrawn = "";
let hasExistingDraw = false;
let currentDashboard = null;
let activeRequests = 0;
let toastTimeout = null;

const views = document.querySelectorAll(".view");
const loader = document.getElementById("loader");
const toast = document.getElementById("toast");

function showView(viewId) {
    const target = document.getElementById(viewId);
    if (!target) return;
    views.forEach(function(view) { view.classList.remove("active"); });
    target.classList.add("active");
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function showLoader() {
    activeRequests += 1;
    loader.classList.remove("hidden");
}

function hideLoader() {
    activeRequests = Math.max(0, activeRequests - 1);
    if (activeRequests === 0) loader.classList.add("hidden");
}

function notify(message, type) {
    toast.textContent = message;
    toast.className = "toast visible" + (type === "error" ? " error" : "");
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(function() {
        toast.className = "toast";
    }, 4200);
}

// Todas as chamadas usam o mesmo tratamento de resposta/erro do Apps Script.
async function fetchAPI(action, data, options) {
    data = data || {};
    options = options || {};
    showLoader();

    try {
        // Envia o formato atual (action + data) e também os campos no nível raiz
        // para manter compatibilidade com versões anteriores do Web App Natal.
        const requestBody = Object.assign({ action: action, data: data }, data);
        requestBody.action = action;
        requestBody.data = data;
        const response = await fetch(API_URL, {
            method: "POST",
            body: JSON.stringify(requestBody),
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            cache: "no-store",
            redirect: "follow",
            credentials: "omit"
        });
        const raw = await response.text();
        let result;

        try {
            result = JSON.parse(raw);
        } catch (parseError) {
            const isHtml = /^\\s*</.test(raw);
            throw new Error(isHtml
                ? "O endereço do Apps Script não retornou JSON. Confira se a implantação Natal está publicada como aplicativo da web e se a URL do frontend é a implantação /exec."
                : "O servidor retornou uma resposta inválida. Tente novamente.");
        }

        if (!response.ok) {
            throw new Error("Não foi possível concluir a solicitação (" + response.status + ").");
        }
        if (result && result.success === false) {
            throw new Error(result.error || "O servidor recusou a solicitação.");
        }

        // O backend mais novo responde {success:true,data:...}; versões anteriores
        // podem devolver diretamente o array/objeto da ação.
        if (result && result.success === true && Object.prototype.hasOwnProperty.call(result, "data")) {
            return result.data;
        }
        if (result && Object.prototype.hasOwnProperty.call(result, "data") &&
            Object.keys(result).length === 1) {
            return result.data;
        }
        return result;
    } catch (error) {
        console.error("Erro na API (" + action + "):", error);
        if (!options.silent) notify(error.message || "Erro na conexão com o servidor.", "error");
        return null;
    } finally {
        hideLoader();
    }
}

function isSuccessful(data) {
    return data !== null && data !== false && (!data || data.success !== false);
}

function setupTagInput(inputId, containerId, arrayRef) {
    const input = document.getElementById(inputId);
    const container = document.getElementById(containerId);

    function renderTags() {
        container.replaceChildren();
        arrayRef.forEach(function(item, index) {
            const tag = document.createElement("span");
            tag.className = "tag";
            const text = document.createElement("span");
            text.className = "tag-text";
            text.textContent = item;

            const removeButton = document.createElement("button");
            removeButton.type = "button";
            removeButton.className = "tag-remove";
            removeButton.setAttribute("aria-label", "Remover " + item);
            removeButton.textContent = "×";
            removeButton.addEventListener("click", function() {
                arrayRef.splice(index, 1);
                renderTags();
            });

            tag.append(text, removeButton);
            container.appendChild(tag);
        });
    }

    function addTag(rawValue) {
        const value = String(rawValue === undefined ? input.value : rawValue)
            .replace(/,/g, "")
            .trim();
        if (value && !arrayRef.some(function(item) {
            return item.toLocaleLowerCase("pt-BR") === value.toLocaleLowerCase("pt-BR");
        })) {
            arrayRef.push(value);
            renderTags();
        }
        input.value = "";
    }

    input.addEventListener("input", function() {
        if (input.value.indexOf(",") >= 0) {
            const parts = input.value.split(",");
            parts.slice(0, -1).forEach(addTag);
            input.value = parts[parts.length - 1];
        }
    });

    input.addEventListener("keydown", function(event) {
        if (event.key === "Enter") {
            event.preventDefault();
            addTag();
        } else if (event.key === "Backspace" && !input.value && arrayRef.length) {
            arrayRef.pop();
            renderTags();
        }
    });

    return { render: renderTags, add: addTag };
}

function parseList(value) {
    if (Array.isArray(value)) return value.map(String).map(function(item) { return item.trim(); }).filter(Boolean);
    if (typeof value !== "string" || !value.trim()) return [];
    return value.split(",").map(function(item) { return item.trim(); }).filter(Boolean);
}

function displayList(value) {
    const items = parseList(value);
    return items.length ? items.join(" · ") : "Nenhum item cadastrado.";
}

function getFriendName(data) {
    if (!data) return "";
    const friend = data.amigoSecreto || data.amigo || data.friendDrawn || data.amigoSorteado;
    if (typeof friend === "string") return friend.trim();
    if (friend && typeof friend === "object") return String(friend.nome || friend.name || "").trim();
    return String(data.amigoSecretoNome || data.nomeAmigoSecreto || "").trim();
}

function fillTags(arrayRef, tagController, value) {
    arrayRef.length = 0;
    parseList(value).forEach(function(item) {
        if (!arrayRef.includes(item)) arrayRef.push(item);
    });
    tagController.render();
}

function generateCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const random = new Uint8Array(6);
    if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(random);
    } else {
        for (let i = 0; i < random.length; i += 1) random[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(random).map(function(value) {
        return chars[value % chars.length];
    }).join("");
}

function validatePassword(password, confirmation, required) {
    if (required && password.length < 4) {
        notify("A senha deve ter pelo menos 4 caracteres.", "error");
        return false;
    }
    if (password && (password.length < 4 || /\s/.test(password))) {
        notify("Use pelo menos 4 caracteres e não inclua espaços na senha.", "error");
        return false;
    }
    if ((password || confirmation) && password !== confirmation) {
        notify("As senhas não coincidem.", "error");
        return false;
    }
    return true;
}

function validateWishlist() {
    if (!wishesArray.length) {
        notify("Adicione pelo menos um item à sua lista de desejos.", "error");
        return false;
    }
    return true;
}

// Navegação
function requireAdminSession() {
    if (!isAdminRoute || !adminSessionToken) {
        notify("Acesso administrativo necessário. Entre pela rota /adm.", "error");
        return false;
    }
    return true;
}

document.querySelectorAll(".btn-voltar-home").forEach(function(button) {
    button.addEventListener("click", function() { showView("view-home"); });
});

document.querySelectorAll(".btn-voltar-config").forEach(function(button) {
    button.addEventListener("click", function() { showView("view-config-options"); });
});

document.querySelector(".btn-voltar-events").addEventListener("click", function() {
    showView("view-list-events");
});

// Criar evento
document.getElementById("btn-novo-evento").addEventListener("click", function() {
    if (!requireAdminSession()) return;
    participantesArray.length = 0;
    participantsTags.render();
    document.querySelectorAll("#view-create-event input").forEach(function(input) { input.value = ""; });
    showView("view-create-event");
});

document.getElementById("btn-editar-evento").addEventListener("click", function() {
    if (!requireAdminSession()) return;
    notify("A edição dos dados do evento ainda não está disponível nesta versão.");
});

document.getElementById("btn-salvar-evento").addEventListener("click", async function() {
    if (!requireAdminSession()) return;
    const nome = document.getElementById("ce-nome").value.trim();
    const dataEvt = document.getElementById("ce-data").value;
    const local = document.getElementById("ce-local").value.trim();
    const link = document.getElementById("ce-link").value.trim();
    const valor = document.getElementById("ce-valor").value;

    if (!nome) return notify("Informe o nome do evento.", "error");
    if (!dataEvt) return notify("Escolha a data do evento.", "error");
    if (!local) return notify("Informe o local do evento.", "error");
    if (link && !getSafeMapsLink(link, "")) {
        return notify("Informe um link HTTPS válido do Google Maps.", "error");
    }
    if (participantesArray.length < 3) return notify("Adicione pelo menos três participantes.", "error");

    const payload = {
        nomeDoEvento: nome,
        data: dataEvt,
        local: local,
        link_local: link,
        valorMinimo: valor,
        participantes: participantesArray.slice(),
        codigo: generateCode(),
        adminToken: adminSessionToken
    };

    const result = await fetchAPI("createEvent", payload);
    if (isSuccessful(result)) {
        const codigoCriado = result && result.codigo ? result.codigo : payload.codigo;
        notify("Evento criado! Código: " + codigoCriado);
        participantesArray.length = 0;
        participantsTags.render();
        document.querySelectorAll("#view-create-event input").forEach(function(input) { input.value = ""; });
        showView("view-home");
    }
});

// A senha administrativa é validada exclusivamente pelo servidor.
// O segredo nunca é embutido no HTML/JavaScript público.
document.getElementById("btn-admin-login").addEventListener("click", async function() {
    if (!isAdminRoute) return;
    const input = document.getElementById("admin-password");
    const password = input.value;
    if (!password) return notify("Digite a senha administrativa.", "error");
    input.value = "";

    const result = await fetchAPI("adminLogin", { password: password });
    const token = result && (result.token || result.sessionToken);
    if (!token || typeof token !== "string" || token.length < 24) {
        adminSessionToken = "";
        notify("O servidor ainda não oferece autenticação administrativa segura.", "error");
        return;
    }

    adminSessionToken = token;
    document.body.classList.add("admin-authorized");
    showView("view-config-options");
});

document.getElementById("admin-password").addEventListener("keydown", function(event) {
    if (event.key === "Enter") document.getElementById("btn-admin-login").click();
});

document.getElementById("btn-admin-logout").addEventListener("click", async function() {
    const token = adminSessionToken;
    adminSessionToken = "";
    document.body.classList.remove("admin-authorized");
    document.getElementById("admin-password").value = "";
    if (token) {
        await fetchAPI("adminLogout", { adminToken: token }, { silent: true });
    }
    showView("view-admin-login");
});

// Entrada e seleção do evento
document.getElementById("btn-entrar").addEventListener("click", async function() {
    const events = await fetchAPI("getEvents");
    if (!Array.isArray(events)) {
        notify("Não foi possível carregar os eventos. Verifique a conexão com o servidor Natal e tente novamente.", "error");
        return;
    }

    const container = document.getElementById("events-list-container");
    container.replaceChildren();

    if (!events.length) {
        const empty = document.createElement("p");
        empty.className = "empty-state";
        empty.textContent = "Nenhum evento disponível no momento.";
        container.appendChild(empty);
    }

    events.forEach(function(eventItem) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "event-option";
        button.textContent = eventItem.nomeDoEvento || "Evento sem nome";
        button.addEventListener("click", function() {
            loadEventLogin(eventItem.codigo, eventItem.nomeDoEvento || "Evento");
        });
        container.appendChild(button);
    });

    showView("view-list-events");

    // A sessão anterior serve apenas para preencher a identidade; a senha continua obrigatória.
    const savedSession = Auth.getSession();
    if (savedSession) {
        const matchingEvent = events.find(function(item) { return String(item.codigo) === savedSession.codigo; });
        if (matchingEvent) {
            await loadEventLogin(matchingEvent.codigo, matchingEvent.nomeDoEvento || savedSession.eventoNome);
            const select = document.getElementById("cn-select-name");
            if (Array.from(select.options).some(function(option) { return option.value === savedSession.nome; })) {
                select.value = savedSession.nome;
                await handleNameSelection(savedSession.nome);
            }
        }
    }
});

async function loadEventLogin(codigo, nomeEvento) {
    currentEventCode = codigo;
    currentEventName = nomeEvento;
    document.getElementById("cn-evento-nome").textContent = nomeEvento;

    const participants = await fetchAPI("getParticipants", { codigo: codigo });
    if (!Array.isArray(participants)) return;

    const select = document.getElementById("cn-select-name");
    select.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Selecione seu nome";
    select.appendChild(placeholder);

    participants.forEach(function(participant) {
        const name = typeof participant === "string" ? participant : (participant && (participant.nome || participant.name)) || "";
        if (!name) return;
        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        select.appendChild(option);
    });

    document.getElementById("cn-senha-login").value = "";
    document.getElementById("login-password-area").classList.add("hidden");
    showView("view-choose-name");
}

document.getElementById("cn-select-name").addEventListener("change", function(event) {
    handleNameSelection(event.target.value);
});

async function handleNameSelection(nome) {
    currentUser = nome;
    document.getElementById("login-password-area").classList.add("hidden");
    if (!nome) return;

    const status = await fetchAPI("checkUser", { codigo: currentEventCode, nome: nome });
    if (!status) return;

    if (status.isFirstAccess) {
        await prepareFirstAccess(status);
    } else {
        document.getElementById("login-password-area").classList.remove("hidden");
        document.getElementById("cn-senha-login").focus();
    }
}

async function prepareFirstAccess(status) {
    document.getElementById("fa-nome-user").textContent = currentUser;
    document.getElementById("fa-senha").value = "";
    document.getElementById("fa-senha-conf").value = "";
    document.getElementById("fa-brincadeira").value = "";
    wishesArray.length = 0;
    wishesTags.render();
    friendDrawn = "";
    hasExistingDraw = false;
    currentDashboard = null;

    // Busca o registro atual antes de permitir um novo sorteio.
    // Isso preserva participantes que já constam na aba "sorteio", mas ainda não têm senha.
    const existingProfile = await fetchAPI("getDashboard", {
        codigo: currentEventCode,
        nome: currentUser
    }, { silent: true });

    const registeredFriend = getFriendName(existingProfile) || getFriendName(status);
    if (existingProfile) {
        currentDashboard = existingProfile;
        const user = existingProfile.usuario || {};
        document.getElementById("fa-brincadeira").value = user.sugestaoBrincadeira || user.brincadeira || "";
        fillTags(wishesArray, wishesTags, user.listaDePresentes || user.listaDeDesejos || "");
    }

    if (registeredFriend) {
        friendDrawn = registeredFriend;
        hasExistingDraw = true;
        document.getElementById("amigo-sorteado-nome").textContent = registeredFriend;
        document.getElementById("resultado-sorteio").classList.remove("hidden");
        document.getElementById("draw-status").textContent = "Encontramos um sorteio já registrado para este participante. Ele será mantido.";
        document.getElementById("draw-status").classList.remove("hidden");
        document.getElementById("btn-sortear").classList.add("hidden");
        document.getElementById("btn-salvar-dados").disabled = false;
    } else {
        document.getElementById("resultado-sorteio").classList.add("hidden");
        document.getElementById("draw-status").classList.add("hidden");
        document.getElementById("btn-sortear").classList.remove("hidden");
        document.getElementById("btn-sortear").disabled = false;
        document.getElementById("btn-salvar-dados").disabled = true;
    }

    showView("view-first-access");
}

// Login
document.getElementById("btn-fazer-login").addEventListener("click", async function() {
    const senha = document.getElementById("cn-senha-login").value;
    if (!senha) return notify("Digite sua senha.", "error");

    const result = await fetchAPI("login", {
        codigo: currentEventCode,
        nome: currentUser,
        senha: senha
    });

    if (isSuccessful(result)) {
        Auth.saveSession(currentUser, currentEventCode, currentEventName);
        document.getElementById("cn-senha-login").value = "";
        await loadDashboard();
    }
});

document.getElementById("cn-senha-login").addEventListener("keydown", function(event) {
    if (event.key === "Enter") document.getElementById("btn-fazer-login").click();
});

// Primeiro acesso e sorteio
document.getElementById("btn-sortear").addEventListener("click", async function() {
    const senha = document.getElementById("fa-senha").value;
    const senhaConf = document.getElementById("fa-senha-conf").value;

    if (!validatePassword(senha, senhaConf, true) || !validateWishlist()) return;

    const available = await fetchAPI("getAvailableFriends", {
        codigo: currentEventCode,
        nome: currentUser
    });

    if (!Array.isArray(available)) return;
    const candidates = available.map(function(item) {
        return typeof item === "string" ? item : (item && (item.nome || item.name)) || "";
    }).filter(function(name) { return name && name !== currentUser; });

    if (!candidates.length) {
        return notify("Não há participantes disponíveis para o sorteio. Fale com a organização.", "error");
    }

    const random = new Uint32Array(1);
    const index = window.crypto && window.crypto.getRandomValues
        ? (window.crypto.getRandomValues(random), random[0] % candidates.length)
        : Math.floor(Math.random() * candidates.length);

    friendDrawn = candidates[index];
    hasExistingDraw = false;
    document.getElementById("amigo-sorteado-nome").textContent = friendDrawn;
    document.getElementById("resultado-sorteio").classList.remove("hidden");
    document.getElementById("btn-sortear").disabled = true;
    document.getElementById("btn-salvar-dados").disabled = false;
});

document.getElementById("btn-salvar-dados").addEventListener("click", async function() {
    const senha = document.getElementById("fa-senha").value;
    const senhaConf = document.getElementById("fa-senha-conf").value;

    if (!validatePassword(senha, senhaConf, true) || !validateWishlist()) return;
    if (!friendDrawn) return notify("Não foi possível identificar seu amigo secreto. Tente novamente.", "error");

    const payload = {
        codigo: currentEventCode,
        nome: currentUser,
        senha: senha,
        sugestaoBrincadeira: document.getElementById("fa-brincadeira").value.trim(),
        listaDePresentes: wishesArray.slice(),
        amigoSecreto: friendDrawn
    };

    const result = await fetchAPI("saveFirstAccess", payload);
    if (isSuccessful(result)) {
        Auth.saveSession(currentUser, currentEventCode, currentEventName);
        notify("Seus dados foram salvos.");
        await loadDashboard();
    }
});

// Dashboard
async function loadDashboard() {
    const data = await fetchAPI("getDashboard", {
        codigo: currentEventCode,
        nome: currentUser
    });
    if (!data) return;

    currentDashboard = data;
    const user = data.usuario || {};
    const friend = data.amigoSecreto || {};
    const event = data.evento || {};

    document.getElementById("dash-user-nome").textContent = user.nome || currentUser;
    document.getElementById("dash-amigo-nome").textContent = friend.nome || getFriendName(data) || "Sorteio não encontrado";
    document.getElementById("dash-amigo-wishes").textContent = displayList(friend.listaDePresentes || friend.listaDeDesejos || "");
    document.getElementById("dash-evento-nome").textContent = event.nomeDoEvento || currentEventName || "—";

    const dateText = event.data ? new Date(event.data).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "A definir";
    document.getElementById("dash-data").textContent = dateText;
    document.getElementById("dash-valor").textContent = event.valorMinimo === undefined || event.valorMinimo === "" ? "A definir" : event.valorMinimo;
    document.getElementById("dash-local").textContent = event.local || "A definir";
    document.getElementById("dash-user-wishes").textContent = displayList(user.listaDePresentes || user.listaDeDesejos || "");

    const local = String(event.local || "").trim();
    const originalLink = String(event.link_local || "").trim();
    const mapLink = getSafeMapsLink(originalLink, local);
    const linkButton = document.getElementById("dash-link-btn");
    const mapContainer = document.getElementById("dash-map-container");

    if (local || mapLink) {
        linkButton.href = mapLink;
        linkButton.classList.remove("hidden");
    } else {
        linkButton.classList.add("hidden");
    }

    const embedUrl = getMapsEmbedUrl(originalLink, local);
    const mapIframe = document.getElementById("dash-map-iframe");
    if (embedUrl) {
        mapIframe.src = embedUrl;
        mapContainer.classList.remove("hidden");
    } else {
        mapIframe.removeAttribute("src");
        mapContainer.classList.add("hidden");
    }

    showView("view-dashboard");
}

function isGoogleMapsHost(hostname) {
    const host = String(hostname || "").toLowerCase();
    return host === "maps.app.goo.gl" ||
        host === "goo.gl" ||
        host === "maps.google.com" ||
        host === "google.com" ||
        host === "www.google.com" ||
        host.endsWith(".google.com");
}

function getSafeMapsLink(originalLink, local) {
    if (originalLink) {
        try {
            const parsed = new URL(originalLink);
            if (parsed.protocol === "https:" && isGoogleMapsHost(parsed.hostname)) {
                return parsed.href;
            }
        } catch (error) {
            // Usa a busca por endereço abaixo quando o link salvo não for válido.
        }
    }
    return local
        ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(local)
        : "";
}

// Extrai coordenadas de URLs completas do Google Maps (q, query, ll, @lat,lng
// e !3dLAT!4dLNG). Links curtos continuam abrindo normalmente; o endereço do
// evento é usado como alternativa para o iframe quando o link não expõe coordenadas.
function normalizeMapCoordinates(value) {
    const match = String(value || "").match(/(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/);
    if (!match) return "";
    const latitude = Number(match[1]);
    const longitude = Number(match[2]);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
        return "";
    }
    return latitude + "," + longitude;
}

function getMapsCoordinates(originalLink) {
    if (!originalLink) return "";
    try {
        const parsed = new URL(originalLink);
        if (parsed.protocol !== "https:" || !isGoogleMapsHost(parsed.hostname)) return "";

        const coordinatePatterns = [
            /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/i,
            /@(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/i
        ];
        const fullUrl = parsed.href;
        for (const pattern of coordinatePatterns) {
            const match = fullUrl.match(pattern);
            if (match) {
                const coordinates = normalizeMapCoordinates(match[1] + "," + match[2]);
                if (coordinates) return coordinates;
            }
        }

        const coordinateParams = ["q", "query", "ll", "center", "destination", "daddr"];
        for (const parameter of coordinateParams) {
            const coordinates = normalizeMapCoordinates(parsed.searchParams.get(parameter));
            if (coordinates) return coordinates;
        }
    } catch (error) {
        // Links inválidos ou externos não são usados para compor o iframe.
    }
    return "";
}

function getMapsEmbedUrl(originalLink, local) {
    const query = getMapsCoordinates(originalLink) || String(local || "").trim();
    return query
        ? "https://www.google.com/maps?q=" + encodeURIComponent(query) + "&output=embed"
        : "";
}

// Edição dos dados pessoais. O amigo sorteado é sempre enviado sem alterações.
document.getElementById("btn-editar-perfil").addEventListener("click", function() {
    const user = currentDashboard && currentDashboard.usuario ? currentDashboard.usuario : {};
    document.getElementById("ep-senha").value = "";
    document.getElementById("ep-senha-conf").value = "";
    document.getElementById("ep-brincadeira").value = user.sugestaoBrincadeira || user.brincadeira || "";
    fillTags(editWishesArray, editWishesTags, user.listaDePresentes || user.listaDeDesejos || "");
    showView("view-edit-profile");
});

document.getElementById("btn-cancelar-edicao").addEventListener("click", function() {
    showView("view-dashboard");
});

document.getElementById("btn-salvar-perfil").addEventListener("click", async function() {
    const newPassword = document.getElementById("ep-senha").value;
    const confirmation = document.getElementById("ep-senha-conf").value;
    if (!validatePassword(newPassword, confirmation, false)) return;
    if (!editWishesArray.length) return notify("Adicione pelo menos um item à sua lista de desejos.", "error");

    const payload = {
        codigo: currentEventCode,
        nome: currentUser,
        sugestaoBrincadeira: document.getElementById("ep-brincadeira").value.trim(),
        listaDePresentes: editWishesArray.slice()
    };
    // O backend preserva a senha atual quando o campo fica em branco.
    if (newPassword) payload.senha = newPassword;

    const result = await fetchAPI("updateProfile", payload);
    if (isSuccessful(result)) {
        notify("Perfil atualizado.");
        await loadDashboard();
    }
});

// Sair
document.getElementById("btn-logout").addEventListener("click", function() {
    Auth.clearSession();
    currentEventCode = "";
    currentEventName = "";
    currentUser = "";
    friendDrawn = "";
    currentDashboard = null;
    document.getElementById("cn-senha-login").value = "";
    showView("view-home");
});

// Inicialização: os scripts são carregados após o HTML.
const participantsTags = setupTagInput("ce-participante-input", "participants-tags", participantesArray);
const wishesTags = setupTagInput("fa-wish-input", "wishes-tags", wishesArray);
const editWishesTags = setupTagInput("ep-wish-input", "edit-wishes-tags", editWishesArray);

(function initializeApplicationRoute() {
    Auth.getSession();
    if (isAdminRoute) {
        document.body.classList.add("admin-route");
        const brand = document.querySelector(".brand span:last-child");
        if (brand) brand.textContent = "painel administrativo";
        showView("view-admin-login");
        document.getElementById("admin-password").focus();
    } else {
        document.body.classList.add("public-route");
    }
})();