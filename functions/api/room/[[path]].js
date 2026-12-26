export async function onRequest(context) {
    const { request, env } = context;

    if (!env?.W2G_ROOM) {
        return new Response(
            JSON.stringify({
                ok: false,
                error: "Real-time room service is not bound yet. Deploy workers/w2g-room-worker and bind W2G_ROOM in Cloudflare Pages."
            }),
            {
                status: 503,
                headers: {
                    "Content-Type": "application/json; charset=utf-8",
                    "Cache-Control": "no-store"
                }
            }
        );
    }

    const url = new URL(request.url);
    const match = url.pathname.match(/^\/api\/room\/([A-Za-z0-9_-]{1,120})(?:\/(ws|init))?$/);
    if (!match) {
        return new Response(JSON.stringify({ ok: false, error: "Invalid room route." }), {
            status: 404,
            headers: { "Content-Type": "application/json; charset=utf-8" }
        });
    }

    const roomId = match[1];
    const stub = env.W2G_ROOM.get(env.W2G_ROOM.idFromName(roomId));
    return stub.fetch(request);
}
