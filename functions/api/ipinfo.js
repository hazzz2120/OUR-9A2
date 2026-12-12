function jsonResponse(payload, status = 200) {
    return Response.json(payload, {
        status,
        headers: {
            "Cache-Control": "no-store"
        }
    });
}

function extractIpFields(data) {
    const location =
        data && typeof data.location === "object" && data.location !== null
            ? data.location
            : {};

    const city =
        typeof location.city === "string" && location.city
            ? location.city
            : (typeof data?.city === "string" && data.city ? data.city : null);

    const region =
        typeof location.state === "string" && location.state
            ? location.state
            : (typeof location.region === "string" && location.region
                ? location.region
                : (typeof data?.region === "string" && data.region ? data.region : null));

    const country =
        typeof location.country === "string" && location.country
            ? location.country
            : (typeof data?.country_name === "string" && data.country_name
                ? data.country_name
                : (typeof data?.country === "string" && data.country ? data.country : null));

    let company = null;
    if (typeof data?.company === "string" && data.company) {
        company = data.company;
    } else if (data?.company && typeof data.company === "object" && data.company.name) {
        company = String(data.company.name);
    } else if (typeof data?.isp === "string" && data.isp) {
        company = data.isp;
    }

    let asn = null;
    if (typeof data?.asn === "string" && data.asn) {
        asn = data.asn;
    } else if (data?.asn && typeof data.asn === "object") {
        const asnNum = data.asn.asn ? `AS${data.asn.asn}` : "";
        const asnOrg = data.asn.org ? String(data.asn.org) : "";
        asn = [asnNum, asnOrg].filter(Boolean).join(" ") || null;
    }

    return { city, region, country, company, asn };
}

export async function onRequestGet(context) {
    const auth = context.request.headers.get("Authorization") || "";
    const adminToken = context.env.ADMIN_TOKEN || "";

    if (!adminToken || auth !== `Bearer ${adminToken}`) {
        return jsonResponse(
            {
                ok: false,
                error: "Không có quyền truy cập."
            },
            401
        );
    }

    const url = new URL(context.request.url);
    const ip = (url.searchParams.get("ip") || "").trim();

    if (!ip || ip === "unknown" || ip.length > 100) {
        return jsonResponse(
            {
                ok: false,
                error: "IP không hợp lệ."
            },
            400
        );
    }

    const db = context.env.DB;

    if (!db) {
        return jsonResponse(
            {
                ok: false,
                error: "D1 chưa được cấu hình."
            },
            503
        );
    }

    try {
        const cached = await db
            .prepare(`
                SELECT ip, city, region, country, company, asn
                FROM ip_geo
                WHERE ip = ?
            `)
            .bind(ip)
            .first();

        if (
            cached &&
            (cached.city || cached.region || cached.country || cached.company || cached.asn)
        ) {
            return jsonResponse({
                ok: true,
                cached: true,
                ip: cached.ip,
                city: cached.city,
                region: cached.region,
                country: cached.country,
                country_name: cached.country,
                company: cached.company,
                asn: cached.asn
            });
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        let upstream;
        let text;
        try {
            upstream = await fetch(
                `https://api.ipapi.is/?q=${encodeURIComponent(ip)}`,
                { signal: controller.signal }
            );
            text = await upstream.text();
        } finally {
            clearTimeout(timeoutId);
        }

        let data;
        try {
            data = JSON.parse(text);
        } catch {
            return jsonResponse(
                {
                    ok: false,
                    error: "API IP trả dữ liệu không hợp lệ.",
                    upstreamStatus: upstream.status
                },
                502
            );
        }

        if (!upstream.ok || data?.error) {
            return jsonResponse(
                {
                    ok: false,
                    error: data?.error || "API IP từ chối yêu cầu.",
                    upstreamStatus: upstream.status
                },
                502
            );
        }

        const { city, region, country, company, asn } = extractIpFields(data);

        if (city || region || country || company || asn) {
            await db
                .prepare(`
                    INSERT OR REPLACE INTO ip_geo
                    (ip, city, region, country, company, asn, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                `)
                .bind(
                    ip,
                    city,
                    region,
                    country,
                    company,
                    asn,
                    new Date().toISOString()
                )
                .run();
        }

        return jsonResponse({
            ok: true,
            cached: false,
            ip,
            city,
            region,
            country,
            country_name: country,
            company,
            asn
        });
    } catch (error) {
        console.error("IP info error:", error);

        return jsonResponse(
            {
                ok: false,
                error: "Lỗi xử lý IP."
            },
            500
        );
    }
}

export async function onRequest(context) {
    if (context.request.method === "GET") {
        return onRequestGet(context);
    }

    return new Response("Method Not Allowed", {
        status: 405,
        headers: { Allow: "GET" }
    });
}
