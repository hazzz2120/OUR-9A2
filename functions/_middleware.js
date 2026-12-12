export async function onRequest(context) {
    const db = context.env.DB;

    if (!db) {
        return context.next();
    }

    const url = new URL(context.request.url);

    // ADMIN VÀ CÁC API TỰ XỬ LÝ BAN/AUTH LUÔN ĐƯỢC ĐI QUA
    if (
        url.pathname === "/admin" ||
        url.pathname === "/admin.html" ||
        url.pathname.startsWith("/api/stats") ||
        url.pathname.startsWith("/api/security") ||
        url.pathname.startsWith("/api/ipinfo") ||
        url.pathname.startsWith("/api/visit") ||
        url.pathname.startsWith("/api/content") ||
        url.pathname.startsWith("/api/media")
    ) {
        return context.next();
    }

    const ip =
        context.request.headers.get("CF-Connecting-IP") ||
        "unknown";

    try {
        const banned = await db
            .prepare(`
                SELECT
                    expires_at,
                    permanent
                FROM banned_ips
                WHERE ip = ?
                LIMIT 1
            `)
            .bind(ip)
            .first();

        if (banned) {
            if (banned.permanent === 1) {
                return new Response(
                    "IP của bạn đã bị chặn vĩnh viễn.",
                    {
                        status: 403,
                        headers: {
                            "Content-Type":
                                "text/plain; charset=UTF-8",
                            "Cache-Control": "no-store"
                        }
                    }
                );
            }

            const expiresMs = banned.expires_at
                ? Date.parse(banned.expires_at)
                : NaN;

            if (
                Number.isFinite(expiresMs) &&
                expiresMs > Date.now()
            ) {
                return new Response(
                    "IP của bạn đang bị chặn.",
                    {
                        status: 403,
                        headers: {
                            "Content-Type":
                                "text/plain; charset=UTF-8",
                            "Cache-Control": "no-store"
                        }
                    }
                );
            }

            await db
                .prepare(`
                    DELETE FROM banned_ips
                    WHERE ip = ?
                `)
                .bind(ip)
                .run();
        }

    } catch (error) {
        console.error(
            "Ban middleware error:",
            error
        );
    }

    return context.next();
}