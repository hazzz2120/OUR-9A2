const MAX_CONTENT_BYTES = 512 * 1024;

function jsonResponse(payload, status = 200) {
    return Response.json(payload, {
        status,
        headers: {
            "Cache-Control": "no-store"
        }
    });
}

function isAuthorized(context) {
    const expectedToken = context.env.ADMIN_TOKEN;
    const authorization = context.request.headers.get("Authorization") || "";
    return Boolean(expectedToken && authorization === `Bearer ${expectedToken}`);
}

async function ensureCmsTables(db) {
    await db.batch([
        db.prepare(`
            CREATE TABLE IF NOT EXISTS site_content (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                data TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        `),
        db.prepare(`
            CREATE TABLE IF NOT EXISTS media_assets (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                mime_type TEXT NOT NULL,
                size INTEGER NOT NULL,
                chunk_count INTEGER NOT NULL,
                created_at TEXT NOT NULL
            )
        `),
        db.prepare(`
            CREATE TABLE IF NOT EXISTS media_chunks (
                asset_id TEXT NOT NULL,
                chunk_index INTEGER NOT NULL,
                data TEXT NOT NULL,
                PRIMARY KEY (asset_id, chunk_index)
            )
        `)
    ]);
}

export async function onRequestGet(context) {
    const db = context.env.DB;
    if (!db) {
        return jsonResponse({ ok: false, error: "D1 chưa được cấu hình." }, 503);
    }

    try {
        await ensureCmsTables(db);

        const row = await db
            .prepare(`
                SELECT data, updated_at
                FROM site_content
                WHERE id = 1
                LIMIT 1
            `)
            .first();

        if (!row) {
            return jsonResponse({
                ok: true,
                data: null,
                updatedAt: null
            });
        }

        let parsed = null;
        try {
            parsed = JSON.parse(row.data);
        } catch (err) {
            console.error("Invalid JSON in site_content:", err);
            return jsonResponse({ ok: false, error: "Dữ liệu nội dung bị lỗi." }, 500);
        }

        return jsonResponse({
            ok: true,
            data: parsed,
            updatedAt: row.updated_at || null
        });
    } catch (error) {
        console.error("Content GET error:", error);
        return jsonResponse({ ok: false, error: "Không thể đọc nội dung." }, 500);
    }
}

async function handleUpsert(context) {
    if (!isAuthorized(context)) {
        return jsonResponse({ ok: false, error: "Không có quyền truy cập." }, 401);
    }

    const db = context.env.DB;
    if (!db) {
        return jsonResponse({ ok: false, error: "D1 chưa được cấu hình." }, 503);
    }

    let body;
    try {
        body = await context.request.json();
    } catch {
        return jsonResponse({ ok: false, error: "Dữ liệu JSON không hợp lệ." }, 400);
    }

    const data = body?.data;
    if (!data || typeof data !== "object" || Array.isArray(data)) {
        return jsonResponse({ ok: false, error: "Trường data phải là object hợp lệ." }, 400);
    }

    const serialized = JSON.stringify(data);
    const byteLength = new TextEncoder().encode(serialized).length;
    if (byteLength > MAX_CONTENT_BYTES) {
        return jsonResponse(
            { ok: false, error: "Dung lượng cấu hình vượt quá giới hạn 512 KB." },
            413
        );
    }

    try {
        await ensureCmsTables(db);
        const updatedAt = new Date().toISOString();

        await db
            .prepare(`
                INSERT INTO site_content (id, data, updated_at)
                VALUES (1, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    data = excluded.data,
                    updated_at = excluded.updated_at
            `)
            .bind(serialized, updatedAt)
            .run();

        return jsonResponse({
            ok: true,
            updatedAt
        });
    } catch (error) {
        console.error("Content PUT/POST error:", error);
        return jsonResponse({ ok: false, error: "Không thể lưu nội dung." }, 500);
    }
}

export async function onRequestPut(context) {
    return handleUpsert(context);
}

export async function onRequestPost(context) {
    return handleUpsert(context);
}

export async function onRequestDelete(context) {
    if (!isAuthorized(context)) {
        return jsonResponse({ ok: false, error: "Không có quyền truy cập." }, 401);
    }

    const db = context.env.DB;
    if (!db) {
        return jsonResponse({ ok: false, error: "D1 chưa được cấu hình." }, 503);
    }

    try {
        await ensureCmsTables(db);
        await db.prepare("DELETE FROM site_content WHERE id = 1").run();
        return jsonResponse({ ok: true });
    } catch (error) {
        console.error("Content DELETE error:", error);
        return jsonResponse({ ok: false, error: "Không thể xóa nội dung." }, 500);
    }
}

export async function onRequest(context) {
    switch (context.request.method) {
        case "GET":
            return onRequestGet(context);
        case "PUT":
            return onRequestPut(context);
        case "POST":
            return onRequestPost(context);
        case "DELETE":
            return onRequestDelete(context);
        default:
            return new Response("Method Not Allowed", {
                status: 405,
                headers: { Allow: "GET, PUT, POST, DELETE" }
            });
    }
}
