const ALLOWED_MIME_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "audio/mpeg",
    "audio/mp4",
    "audio/ogg",
    "audio/wav",
    "audio/webm",
    "video/mp4",
    "video/webm",
    "video/quicktime",
    "video/ogg"
]);

const MAX_FILE_SIZE = 15 * 1024 * 1024;
const MAX_CHUNK_COUNT = 50;
const MAX_CHUNK_DATA_BYTES = 650 * 1024;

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

function decodeBase64ToBytes(base64Str) {
    const clean = base64Str.replace(/\s+/g, "");
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

function parseRangeHeader(rangeHeader, totalLength) {
    if (!rangeHeader || !rangeHeader.startsWith("bytes=")) {
        return null;
    }

    const spec = rangeHeader.slice(6).split(",")[0].trim();
    const dashIndex = spec.indexOf("-");
    if (dashIndex === -1) {
        return { invalid: true };
    }

    const startPart = spec.slice(0, dashIndex).trim();
    const endPart = spec.slice(dashIndex + 1).trim();

    let start;
    let end;

    if (startPart === "") {
        const suffix = Number(endPart);
        if (!Number.isInteger(suffix) || suffix <= 0) {
            return { invalid: true };
        }
        start = Math.max(0, totalLength - suffix);
        end = totalLength - 1;
    } else {
        start = Number(startPart);
        end = endPart === "" ? totalLength - 1 : Number(endPart);
        if (
            !Number.isInteger(start) ||
            !Number.isInteger(end) ||
            start < 0 ||
            start >= totalLength ||
            end < start
        ) {
            return { invalid: true };
        }
        end = Math.min(end, totalLength - 1);
    }

    return { start, end, invalid: false };
}

export async function onRequestGet(context) {
    const db = context.env.DB;
    if (!db) {
        return jsonResponse({ ok: false, error: "D1 chưa được cấu hình." }, 503);
    }

    const url = new URL(context.request.url);
    const listParam = url.searchParams.get("list");

    try {
        await ensureCmsTables(db);

        if (listParam === "1") {
            if (!isAuthorized(context)) {
                return jsonResponse({ ok: false, error: "Không có quyền truy cập." }, 401);
            }

            const rows = await db
                .prepare(`
                    SELECT id, filename, mime_type, size, created_at
                    FROM media_assets
                    ORDER BY created_at DESC
                    LIMIT 500
                `)
                .all();

            const items = (rows.results || []).map(item => ({
                id: item.id,
                filename: item.filename,
                mimeType: item.mime_type,
                size: Number(item.size || 0),
                url: `/api/media?id=${encodeURIComponent(item.id)}`,
                createdAt: item.created_at
            }));

            return jsonResponse({ ok: true, items });
        }

        const id = (url.searchParams.get("id") || "").trim();
        if (!id) {
            return jsonResponse({ ok: false, error: "Thiếu id media." }, 400);
        }

        const asset = await db
            .prepare(`
                SELECT id, filename, mime_type, size, chunk_count
                FROM media_assets
                WHERE id = ?
                LIMIT 1
            `)
            .bind(id)
            .first();

        if (!asset) {
            return jsonResponse({ ok: false, error: "Không tìm thấy media." }, 404);
        }

        const chunksResult = await db
            .prepare(`
                SELECT chunk_index, data
                FROM media_chunks
                WHERE asset_id = ?
                ORDER BY chunk_index ASC
            `)
            .bind(id)
            .all();

        const chunks = chunksResult.results || [];
        if (chunks.length !== Number(asset.chunk_count)) {
            return jsonResponse({ ok: false, error: "Dữ liệu media chưa hoàn chỉnh." }, 404);
        }

        const decodedParts = [];
        let totalBytes = 0;
        for (const chunk of chunks) {
            const bytes = decodeBase64ToBytes(chunk.data);
            decodedParts.push(bytes);
            totalBytes += bytes.byteLength;
        }

        const fullBuffer = new Uint8Array(totalBytes);
        let offset = 0;
        for (const part of decodedParts) {
            fullBuffer.set(part, offset);
            offset += part.byteLength;
        }

        const baseHeaders = {
            "Content-Type": asset.mime_type,
            "X-Content-Type-Options": "nosniff",
            "Accept-Ranges": "bytes",
            "Cache-Control": "public, max-age=31536000, immutable"
        };

        const rangeHeader = context.request.headers.get("Range");
        if (rangeHeader) {
            const range = parseRangeHeader(rangeHeader, totalBytes);
            if (range && range.invalid) {
                return new Response(null, {
                    status: 416,
                    headers: {
                        ...baseHeaders,
                        "Content-Range": `bytes */${totalBytes}`
                    }
                });
            }

            if (range) {
                const slice = fullBuffer.subarray(range.start, range.end + 1);
                return new Response(slice, {
                    status: 206,
                    headers: {
                        ...baseHeaders,
                        "Content-Range": `bytes ${range.start}-${range.end}/${totalBytes}`,
                        "Content-Length": String(slice.byteLength)
                    }
                });
            }
        }

        return new Response(fullBuffer, {
            status: 200,
            headers: {
                ...baseHeaders,
                "Content-Length": String(totalBytes)
            }
        });
    } catch (error) {
        console.error("Media GET error:", error);
        return jsonResponse({ ok: false, error: "Không thể tải media." }, 500);
    }
}

export async function onRequestPost(context) {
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

    const action = body?.action;

    try {
        await ensureCmsTables(db);

        if (action === "init") {
            const filename = typeof body.filename === "string" ? body.filename.trim() : "";
            const mimeType = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
            const size = Number(body.size);
            const chunkCount = Number(body.chunkCount);

            if (!filename || filename.length > 255) {
                return jsonResponse({ ok: false, error: "Tên file không hợp lệ." }, 400);
            }

            if (!ALLOWED_MIME_TYPES.has(mimeType)) {
                return jsonResponse({ ok: false, error: "Định dạng file không được phép." }, 400);
            }

            if (!Number.isInteger(size) || size <= 0 || size > MAX_FILE_SIZE) {
                return jsonResponse({ ok: false, error: "Kích thước file không hợp lệ (tối đa 15 MB)." }, 400);
            }

            if (!Number.isInteger(chunkCount) || chunkCount < 1 || chunkCount > MAX_CHUNK_COUNT) {
                return jsonResponse({ ok: false, error: "Số lượng chunk không hợp lệ (tối đa 50)." }, 400);
            }

            const id = crypto.randomUUID();
            const createdAt = new Date().toISOString();

            await db
                .prepare(`
                    INSERT INTO media_assets (id, filename, mime_type, size, chunk_count, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                `)
                .bind(id, filename, mimeType, size, chunkCount, createdAt)
                .run();

            return jsonResponse({ ok: true, id });
        }

        if (action === "chunk") {
            const id = typeof body.id === "string" ? body.id.trim() : "";
            const chunkIndex = Number(body.chunkIndex);
            const data = typeof body.data === "string" ? body.data : "";

            if (!id) {
                return jsonResponse({ ok: false, error: "Thiếu id media." }, 400);
            }

            if (!data || data.length > MAX_CHUNK_DATA_BYTES) {
                return jsonResponse({ ok: false, error: "Dữ liệu chunk không hợp lệ hoặc vượt quá 650 KB." }, 400);
            }

            const asset = await db
                .prepare("SELECT chunk_count FROM media_assets WHERE id = ? LIMIT 1")
                .bind(id)
                .first();

            if (!asset) {
                return jsonResponse({ ok: false, error: "Không tìm thấy phiên upload media." }, 404);
            }

            if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= Number(asset.chunk_count)) {
                return jsonResponse({ ok: false, error: "chunkIndex không hợp lệ." }, 400);
            }

            await db
                .prepare(`
                    INSERT OR REPLACE INTO media_chunks (asset_id, chunk_index, data)
                    VALUES (?, ?, ?)
                `)
                .bind(id, chunkIndex, data)
                .run();

            return jsonResponse({ ok: true, chunkIndex });
        }

        if (action === "complete") {
            const id = typeof body.id === "string" ? body.id.trim() : "";
            if (!id) {
                return jsonResponse({ ok: false, error: "Thiếu id media." }, 400);
            }

            const asset = await db
                .prepare("SELECT chunk_count FROM media_assets WHERE id = ? LIMIT 1")
                .bind(id)
                .first();

            if (!asset) {
                return jsonResponse({ ok: false, error: "Không tìm thấy media." }, 404);
            }

            const countRow = await db
                .prepare("SELECT COUNT(*) AS cnt FROM media_chunks WHERE asset_id = ?")
                .bind(id)
                .first();

            if (Number(countRow?.cnt || 0) !== Number(asset.chunk_count)) {
                return jsonResponse({ ok: false, error: "Thiếu chunk dữ liệu." }, 400);
            }

            return jsonResponse({
                ok: true,
                id,
                url: `/api/media?id=${encodeURIComponent(id)}`
            });
        }

        return jsonResponse({ ok: false, error: "Action không hợp lệ." }, 400);
    } catch (error) {
        console.error("Media POST error:", error);
        return jsonResponse({ ok: false, error: "Lỗi xử lý media." }, 500);
    }
}

export async function onRequestDelete(context) {
    if (!isAuthorized(context)) {
        return jsonResponse({ ok: false, error: "Không có quyền truy cập." }, 401);
    }

    const db = context.env.DB;
    if (!db) {
        return jsonResponse({ ok: false, error: "D1 chưa được cấu hình." }, 503);
    }

    const url = new URL(context.request.url);
    const id = (url.searchParams.get("id") || "").trim();
    if (!id) {
        return jsonResponse({ ok: false, error: "Thiếu id media." }, 400);
    }

    try {
        await ensureCmsTables(db);
        await db.batch([
            db.prepare("DELETE FROM media_chunks WHERE asset_id = ?").bind(id),
            db.prepare("DELETE FROM media_assets WHERE id = ?").bind(id)
        ]);
        return jsonResponse({ ok: true, id });
    } catch (error) {
        console.error("Media DELETE error:", error);
        return jsonResponse({ ok: false, error: "Không thể xóa media." }, 500);
    }
}

export async function onRequest(context) {
    switch (context.request.method) {
        case "GET":
            return onRequestGet(context);
        case "POST":
            return onRequestPost(context);
        case "DELETE":
            return onRequestDelete(context);
        default:
            return new Response("Method Not Allowed", {
                status: 405,
                headers: { Allow: "GET, POST, DELETE" }
            });
    }
}
