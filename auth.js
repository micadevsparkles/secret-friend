// A sessão guarda apenas a identificação do participante.
// Senhas nunca são persistidas no navegador.
const Auth = {
    saveSession: function(nome, codigo, eventoNome) {
        const sessionData = {
            nome: String(nome || ""),
            codigo: String(codigo || ""),
            eventoNome: String(eventoNome || "")
        };
        localStorage.setItem("amigoSecretoSession", JSON.stringify(sessionData));
    },

    getSession: function() {
        try {
            const raw = localStorage.getItem("amigoSecretoSession");
            if (!raw) return null;
            const stored = JSON.parse(raw);
            if (!stored || !stored.nome || !stored.codigo) return null;

            // Remove dados sensíveis de sessões antigas que guardavam a senha.
            const safeSession = {
                nome: String(stored.nome),
                codigo: String(stored.codigo),
                eventoNome: String(stored.eventoNome || "")
            };
            if (JSON.stringify(stored) !== JSON.stringify(safeSession)) {
                localStorage.setItem("amigoSecretoSession", JSON.stringify(safeSession));
            }
            return safeSession;
        } catch (error) {
            localStorage.removeItem("amigoSecretoSession");
            return null;
        }
    },

    clearSession: function() {
        localStorage.removeItem("amigoSecretoSession");
    },

    hasSession: function() {
        return this.getSession() !== null;
    }
};