import { DurableObject } from "cloudflare:workers";

const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{1,120}$/;
const MAX_CHAT_HISTORY = 100;
const MAX_MESSAGE_LENGTH = 400;
const MAX_GIF_URL_LENGTH = 600;
const MAX_GIF_DATA_LENGTH = 900000;
const SAFE_DATA_IMAGE_RE = /^data:image\/(?:gif|webp|png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/i;

function sanitizeGifUrl(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("data:")) {
        if (trimmed.length <= MAX_GIF_DATA_LENGTH && SAFE_DATA_IMAGE_RE.test(trimmed)) {
            return trimmed;
        }
        return "";
    }
    if (trimmed.length > MAX_GIF_URL_LENGTH) return "";
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
            return parsed.toString();
        }
    } catch {}
    return "";
}

function corsHeaders(request) {
    const origin = request.headers.get("Origin") || "*";
    return {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Accept"
    };
}

function json(status, data, request) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            ...corsHeaders(request)
        }
    });
}

function sanitizeRoomState(input = {}) {
    const out = {};
    if (typeof input.title === "string") out.title = input.title.trim().slice(0, 140);
    if (typeof input.roomName === "string") out.roomName = input.roomName.trim().slice(0, 140);
    if (typeof input.poster === "string") out.poster = input.poster.trim().slice(0, 500);
    if (typeof input.year === "string") out.year = input.year.trim().slice(0, 20);
    if (typeof input.format === "string") out.format = input.format.trim().slice(0, 30);
    if (typeof input.description === "string") out.description = input.description.trim().slice(0, 1200);
    if (typeof input.returnUrl === "string") out.returnUrl = input.returnUrl.trim().slice(0, 300);
    if (typeof input.w2gUrl === "string") out.w2gUrl = input.w2gUrl.trim().slice(0, 300);
    if (typeof input.server === "string") out.server = input.server.trim().slice(0, 60);
    if (input.lang === "sub" || input.lang === "dub") out.lang = input.lang;
    if (Number.isFinite(Number(input.episode)) && Number(input.episode) >= 1) {
        out.episode = Math.min(2000, Math.floor(Number(input.episode)));
    }
    if (Number.isFinite(Number(input.totalEpisodes)) && Number(input.totalEpisodes) >= 1) {
        out.totalEpisodes = Math.min(2000, Math.floor(Number(input.totalEpisodes)));
    }
    if (typeof input.isLive === "boolean") out.isLive = input.isLive;
    if (typeof input.autoNext === "boolean") out.autoNext = input.autoNext;
    if (input.startedAt === null || Number.isFinite(Number(input.startedAt))) {
        out.startedAt = input.startedAt === null ? null : Math.floor(Number(input.startedAt));
    }
    return out;
}

export class WatchPartyRoom extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        this.ctx = ctx;
        this.env = env;

        this.ctx.blockConcurrencyWhile(async () => {
            this.ctx.storage.sql.exec(`
                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    author TEXT NOT NULL,
                    text TEXT NOT NULL,
                    time TEXT NOT NULL,
                    created_at INTEGER NOT NULL,
                    kind TEXT NOT NULL DEFAULT 'chat',
                    gif TEXT NOT NULL DEFAULT ''
                );
                CREATE TABLE IF NOT EXISTS room_state (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
            `);
            try {
                this.ctx.storage.sql.exec("ALTER TABLE messages ADD COLUMN kind TEXT NOT NULL DEFAULT 'chat'");
            } catch {}
            try {
                this.ctx.storage.sql.exec("ALTER TABLE messages ADD COLUMN gif TEXT NOT NULL DEFAULT ''");
            } catch {}
        });
    }

    readState() {
        const row = this.ctx.storage.sql
            .exec("SELECT value FROM room_state WHERE key = 'state'")
            .toArray()[0];
        if (!row?.value) return {};
        try {
            return JSON.parse(row.value) || {};
        } catch {
            return {};
        }
    }

    writeState(patch) {
        const next = { ...this.readState(), ...sanitizeRoomState(patch) };
        this.ctx.storage.sql.exec(
            "INSERT INTO room_state (key, value) VALUES ('state', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            JSON.stringify(next)
        );
        return next;
    }

    readMessages() {
        return this.ctx.storage.sql
            .exec("SELECT author, text, time, kind, gif FROM messages ORDER BY id DESC LIMIT ?", MAX_CHAT_HISTORY)
            .toArray()
            .reverse();
    }

    saveMessage(msg) {
        const author = String(msg.author || "Guest").trim().slice(0, 40) || "Guest";
        const text = String(msg.text || "").trim().slice(0, MAX_MESSAGE_LENGTH);
        const time = String(msg.time || "").trim().slice(0, 20);
        const kind = msg.kind === "system" ? "system" : "chat";
        const gif = kind === "system" ? "" : sanitizeGifUrl(msg.gif);
        if (!text && !gif) return null;

        this.ctx.storage.sql.exec(
            "INSERT INTO messages (author, text, time, created_at, kind, gif) VALUES (?, ?, ?, ?, ?, ?)",
            author,
            text,
            time,
            Date.now(),
            kind,
            gif
        );
        this.ctx.storage.sql.exec(
            "DELETE FROM messages WHERE id NOT IN (SELECT id FROM messages ORDER BY id DESC LIMIT ?)",
            MAX_CHAT_HISTORY
        );
        return { author, text, time, kind, gif };
    }

    announceSystem(author, text, time = "") {
        const saved = this.saveMessage({ author, text, time, kind: "system" });
        if (saved) {
            this.broadcast({ type: "chat", message: saved });
        }
    }

    handleSocketDisconnect(ws) {
        let meta = null;
        try {
            meta = ws.deserializeAttachment();
        } catch {}
        if (meta?.announced && meta?.name) {
            try {
                ws.serializeAttachment({ ...meta, announced: false });
            } catch {}
            const label = meta.isHost && meta.name.toLowerCase() !== "host" && !meta.name.toLowerCase().endsWith("(host)")
                ? `${meta.name} (Host)`
                : meta.name;
            this.announceSystem(label, `${label} left the room`);
        }
        try {
            ws.close();
        } catch {}
        this.broadcastPresence();
    }

    broadcast(payload, excludeWs = null) {
        const encoded = JSON.stringify(payload);
        for (const ws of this.ctx.getWebSockets()) {
            if (excludeWs && ws === excludeWs) continue;
            try {
                ws.send(encoded);
            } catch {
                // Dead socket will be cleaned up on close/error.
            }
        }
    }

    broadcastPresence() {
        const viewers = this.ctx.getWebSockets().length;
        this.broadcast({ type: "presence", viewers });
    }

    async fetch(request) {
        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: corsHeaders(request) });
        }

        const url = new URL(request.url);

        if (request.method === "POST" && url.pathname.endsWith("/init")) {
            let body = {};
            try {
                body = await request.json();
            } catch {
                return json(400, { ok: false, error: "Invalid JSON body." }, request);
            }
            const state = this.writeState(body);
            return json(200, { ok: true, state }, request);
        }

        if (request.headers.get("Upgrade") !== "websocket") {
            return json(200, {
                ok: true,
                state: this.readState(),
                viewers: this.ctx.getWebSockets().length
            }, request);
        }

        const pair = new WebSocketPair();
        const client = pair[0];
        const server = pair[1];

        this.ctx.acceptWebSocket(server);

        const initPacket = {
            type: "init",
            state: this.readState(),
            messages: this.readMessages(),
            viewers: this.ctx.getWebSockets().length
        };
        try {
            server.send(JSON.stringify(initPacket));
        } catch {}

        this.broadcastPresence();

        return new Response(null, { status: 101, webSocket: client });
    }

    async webSocketMessage(ws, rawMessage) {
        let data = null;
        try {
            data = JSON.parse(typeof rawMessage === "string" ? rawMessage : new TextDecoder().decode(rawMessage));
        } catch {
            return;
        }
        if (!data || typeof data !== "object") return;

        if (data.type === "join") {
            const name = String(data.name || "Guest").trim().slice(0, 40) || "Guest";
            const isHost = Boolean(data.isHost);
            let prev = null;
            try {
                prev = ws.deserializeAttachment();
            } catch {}
            try {
                ws.serializeAttachment({ name, isHost, announced: true });
            } catch {}
            if (!prev?.announced) {
                const time = String(data.time || "").trim().slice(0, 20);
                const label = isHost && name.toLowerCase() !== "host" && !name.toLowerCase().endsWith("(host)")
                    ? `${name} (Host)`
                    : name;
                this.announceSystem(label, `${label} joined the room`, time);
            }
            return;
        }

        if (data.type === "chat" && data.message) {
            const saved = this.saveMessage({ ...data.message, kind: "chat" });
            if (saved) {
                this.broadcast({ type: "chat", message: saved });
            }
            return;
        }

        if (data.type === "state" && data.patch && typeof data.patch === "object") {
            const nextState = this.writeState(data.patch);
            this.broadcast({ type: "state", state: nextState }, ws);
        }
    }

    async webSocketClose(ws) {
        this.handleSocketDisconnect(ws);
    }

    async webSocketError(ws) {
        this.handleSocketDisconnect(ws);
    }
}

export default {
    async fetch(request, env) {
        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: corsHeaders(request) });
        }

        const url = new URL(request.url);
        const match = url.pathname.match(/^\/(?:api\/room|room)\/([A-Za-z0-9_-]{1,120})(?:\/(ws|init))?$/);
        if (!match || !ROOM_ID_PATTERN.test(match[1])) {
            return json(404, { ok: false, error: "Room route not found." }, request);
        }

        const roomId = match[1];
        const stub = env.W2G_ROOM.get(env.W2G_ROOM.idFromName(roomId));
        return stub.fetch(request);
    }
};
