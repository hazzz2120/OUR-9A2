(() => {
    "use strict";

    const CHUNK_RAW_BYTES = 350 * 1024;
    const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
    const MAX_CHUNKS = 50;
    const SECTION_LABELS = {
        members: "Thành viên",
        gallery: "Khoảnh khắc",
        timeline: "Dòng thời gian",
        video: "Video kỷ niệm",
        wishes: "Lời nhắn nhủ",
        music: "Âm nhạc"
    };

    let cmsData = null;
    let isDirty = false;
    let initialized = false;
    let mediaItems = [];
    let wishesSearchQuery = "";
    let wishesPendingOnly = false;

    const app = () => window.AdminApp;
    const esc = v => app().escapeHtml(v);

    function clone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    function isPlainObject(v) {
        return Boolean(v) && typeof v === "object" && !Array.isArray(v);
    }

    function deepMerge(base, override) {
        if (!isPlainObject(base)) return override !== undefined ? clone(override) : base;
        const result = clone(base);
        if (!isPlainObject(override)) return result;
        for (const key of Object.keys(override)) {
            const val = override[key];
            if (Array.isArray(val)) {
                result[key] = clone(val);
            } else if (isPlainObject(val) && isPlainObject(result[key])) {
                result[key] = deepMerge(result[key], val);
            } else if (val !== undefined) {
                result[key] = clone(val);
            }
        }
        return result;
    }

    function getDefaultConfig() {
        return clone(window.DEFAULT_SITE_CONFIG || {});
    }

    function setDirty(dirty) {
        isDirty = Boolean(dirty);
        const badge = document.querySelector("#cmsDirtyBadge");
        if (!badge) return;
        badge.classList.toggle("is-dirty", isDirty);
        badge.textContent = isDirty ? "● Có thay đổi chưa lưu" : "Đã đồng bộ";
    }

    function markDirty() {
        if (!isDirty) setDirty(true);
    }

    function formatBytes(bytes) {
        const n = Number(bytes || 0);
        if (n < 1024) return `${n} B`;
        if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
        return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    }

    function moveArrayItem(arr, index, delta) {
        const target = index + delta;
        if (target < 0 || target >= arr.length) return false;
        const [item] = arr.splice(index, 1);
        arr.splice(target, 0, item);
        return true;
    }

    function setByPath(obj, path, value) {
        const parts = path.split(".");
        let cur = obj;
        for (let i = 0; i < parts.length - 1; i++) {
            const key = parts[i];
            if (!isPlainObject(cur[key])) cur[key] = {};
            cur = cur[key];
        }
        cur[parts[parts.length - 1]] = value;
    }

    function getByPath(obj, path, fallback = "") {
        const parts = path.split(".");
        let cur = obj;
        for (const key of parts) {
            if (cur == null) return fallback;
            cur = cur[key];
        }
        return cur === undefined || cur === null ? fallback : cur;
    }

    // =========================
    // IMAGE COMPRESSION & CHUNKED MEDIA UPLOAD
    // =========================

    async function compressImageToWebP(file, maxDim = 1400, quality = 0.82) {
        if (!file.type.startsWith("image/") || file.type === "image/gif") {
            return file;
        }
        return new Promise((resolve, reject) => {
            const img = new Image();
            const objectUrl = URL.createObjectURL(file);
            img.onload = () => {
                URL.revokeObjectURL(objectUrl);
                let { width, height } = img;
                if (width > maxDim || height > maxDim) {
                    if (width >= height) {
                        height = Math.round((height * maxDim) / width);
                        width = maxDim;
                    } else {
                        width = Math.round((width * maxDim) / height);
                        height = maxDim;
                    }
                }
                const canvas = document.createElement("canvas");
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, width, height);
                canvas.toBlob(blob => {
                    if (!blob) {
                        reject(new Error("Không thể nén ảnh WebP."));
                        return;
                    }
                    const baseName = file.name.replace(/\.[^.]+$/, "");
                    resolve(new File([blob], `${baseName}.webp`, { type: "image/webp" }));
                }, "image/webp", quality);
            };
            img.onerror = () => {
                URL.revokeObjectURL(objectUrl);
                reject(new Error("Không thể đọc file ảnh."));
            };
            img.src = objectUrl;
        });
    }

    function arrayBufferToBase64(buffer) {
        const bytes = new Uint8Array(buffer);
        let binary = "";
        const step = 0x8000;
        for (let i = 0; i < bytes.length; i += step) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
        }
        return btoa(binary);
    }

    async function postMediaJson(payload) {
        const res = await fetch("/api/media", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${app().getToken()}`
            },
            body: JSON.stringify(payload)
        });
        const data = await app().parseJsonSafe(res);
        if (!res.ok || !data.ok) {
            throw new Error(data.error || "Lỗi tải lên media.");
        }
        return data;
    }

    function inferMimeType(file) {
        const rawType = String(file?.type || "").trim().toLowerCase();
        if (rawType && rawType !== "application/octet-stream") {
            return rawType;
        }
        const name = String(file?.name || "").toLowerCase();
        if (/\.mp4$|\.m4v$/.test(name)) return "video/mp4";
        if (/\.webm$/.test(name)) return "video/webm";
        if (/\.mov$/.test(name)) return "video/quicktime";
        if (/\.ogv$/.test(name)) return "video/ogg";
        if (/\.jpe?g$/.test(name)) return "image/jpeg";
        if (/\.png$/.test(name)) return "image/png";
        if (/\.webp$/.test(name)) return "image/webp";
        if (/\.gif$/.test(name)) return "image/gif";
        if (/\.mp3$/.test(name)) return "audio/mpeg";
        if (/\.wav$/.test(name)) return "audio/wav";
        return rawType;
    }

    async function uploadFileToMedia(rawFile, { compressImage = true, onProgress } = {}) {
        const detectedMime = inferMimeType(rawFile);
        const file = compressImage && detectedMime.startsWith("image/")
            ? await compressImageToWebP(rawFile, 1400, 0.82)
            : rawFile;

        if (file.size > MAX_UPLOAD_BYTES) {
            throw new Error(`File "${file.name}" vượt quá giới hạn 15 MB.`);
        }

        const chunkCount = Math.max(1, Math.ceil(file.size / CHUNK_RAW_BYTES));
        if (chunkCount > MAX_CHUNKS) {
            throw new Error(`File "${file.name}" quá lớn (vượt quá ${MAX_CHUNKS} phần).`);
        }

        const initRes = await postMediaJson({
            action: "init",
            filename: file.name,
            mimeType: inferMimeType(file) || "application/octet-stream",
            size: file.size,
            chunkCount
        });

        const assetId = initRes.id;
        for (let i = 0; i < chunkCount; i++) {
            const slice = file.slice(i * CHUNK_RAW_BYTES, (i + 1) * CHUNK_RAW_BYTES);
            const buf = await slice.arrayBuffer();
            const base64 = arrayBufferToBase64(buf);
            await postMediaJson({
                action: "chunk",
                id: assetId,
                chunkIndex: i,
                data: base64
            });
            if (typeof onProgress === "function") {
                onProgress(Math.round(((i + 1) / chunkCount) * 100));
            }
        }

        const doneRes = await postMediaJson({
            action: "complete",
            id: assetId
        });

        return doneRes.url;
    }

    async function fetchMediaList() {
        const res = await fetch("/api/media?list=1", {
            headers: { Authorization: `Bearer ${app().getToken()}` }
        });
        const data = await app().parseJsonSafe(res);
        if (!res.ok || !data.ok) {
            throw new Error(data.error || "Không thể tải danh sách media.");
        }
        mediaItems = Array.isArray(data.items) ? data.items : [];
        return mediaItems;
    }

    async function openMediaPicker(onSelect, filter = "") {
        const modal = document.querySelector("#mediaPickerModal");
        const listEl = document.querySelector("#mediaPickerList");
        listEl.innerHTML = `<span class="muted">Đang tải thư viện media...</span>`;
        modal.classList.remove("hidden");

        try {
            const items = await fetchMediaList();
            const prefixes = Array.isArray(filter) ? filter.filter(Boolean) : (filter ? [filter] : []);
            const filtered = prefixes.length
                ? items.filter(it => prefixes.some(p => String(it.mimeType || "").startsWith(p)))
                : items;

            if (filtered.length === 0) {
                listEl.innerHTML = `<span class="muted">Chưa có media phù hợp trong D1.</span>`;
                return;
            }

            listEl.innerHTML = filtered.map((item, idx) => {
                const isImg = String(item.mimeType || "").startsWith("image/");
                const isAudio = String(item.mimeType || "").startsWith("audio/");
                const preview = isImg
                    ? `<img src="${esc(item.url)}" alt="${esc(item.filename)}">`
                    : (isAudio ? "🎵" : "🎬");
                return `
                    <div class="media-card">
                        <div class="media-preview">${preview}</div>
                        <div style="font-size:13px;font-weight:600;word-break:break-all;">${esc(item.filename)}</div>
                        <div class="muted" style="font-size:12px;">${formatBytes(item.size)}</div>
                        <button type="button" class="btn-sm btn-primary" data-pick-idx="${idx}">Chọn</button>
                    </div>
                `;
            }).join("");

            listEl.onclick = e => {
                const btn = e.target.closest("button[data-pick-idx]");
                if (!btn) return;
                const chosen = filtered[Number(btn.dataset.pickIdx)];
                if (chosen) {
                    modal.classList.add("hidden");
                    onSelect(chosen.url, chosen);
                }
            };
        } catch (err) {
            listEl.innerHTML = `<span class="muted">${esc(err.message)}</span>`;
        }
    }

    function pickLocalFileAndUpload(accept, opts, onUrl) {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = accept;
        input.onchange = async () => {
            const file = input.files && input.files[0];
            if (!file) return;
            try {
                app().showToast(`Đang tải lên "${file.name}"...`, "info", 2500);
                const url = await uploadFileToMedia(file, opts);
                onUrl(url);
                app().showToast("Tải lên thành công.", "success");
            } catch (err) {
                app().showToast(err.message, "error");
            }
        };
        input.click();
    }

    // =========================
    // RENDER: SETTINGS TAB
    // =========================

    function renderSettingsTab() {
        const root = document.querySelector("#tab-settings");
        const c = cmsData;

        const sectionRows = Object.keys(SECTION_LABELS).map(key => {
            const sec = (c.sections && c.sections[key]) || { subtitle: "", title: "" };
            const visible = c.visibility ? c.visibility[key] !== false : true;
            return `
                <div class="cms-item-card">
                    <div class="cms-item-head">
                        <strong>Mục: ${esc(SECTION_LABELS[key])}</strong>
                        <label class="checkbox-row">
                            <input type="checkbox" data-path="visibility.${key}" ${visible ? "checked" : ""}>
                            Hiển thị mục này
                        </label>
                    </div>
                    <div class="form-grid">
                        <label class="form-field">
                            Tiêu đề phụ (subtitle)
                            <input type="text" data-path="sections.${key}.subtitle" value="${esc(sec.subtitle || "")}">
                        </label>
                        <label class="form-field">
                            Tiêu đề chính (title)
                            <input type="text" data-path="sections.${key}.title" value="${esc(sec.title || "")}">
                        </label>
                    </div>
                </div>
            `;
        }).join("");

        root.innerHTML = `
            <section class="panel" style="margin-top:0;">
                <h2>⚙️ Thông tin chung &amp; Hero</h2>
                <div class="form-grid">
                    <label class="form-field">
                        Tên lớp / Tiêu đề Hero (className)
                        <input type="text" data-path="className" value="${esc(c.className || "")}">
                    </label>
                    <label class="form-field">
                        Logo Navbar (logoText)
                        <input type="text" data-path="logoText" value="${esc(c.logoText || "")}">
                    </label>
                    <label class="form-field">
                        Dòng phụ Hero (heroSubtitle)
                        <input type="text" data-path="heroSubtitle" value="${esc(c.heroSubtitle || "")}">
                    </label>
                    <label class="form-field">
                        Nút Hero 1 (heroBtn1Text)
                        <input type="text" data-path="heroBtn1Text" value="${esc(c.heroBtn1Text || "")}">
                    </label>
                    <label class="form-field">
                        Nút Hero 2 (heroBtn2Text)
                        <input type="text" data-path="heroBtn2Text" value="${esc(c.heroBtn2Text || "")}">
                    </label>
                    <label class="form-field">
                        Ảnh nền Hero (heroBackground)
                        <div class="input-with-btn">
                            <input type="text" id="heroBgInput" data-path="heroBackground" value="${esc(c.heroBackground || "")}">
                            <button type="button" class="btn-sm btn-primary" data-upload-target="heroBgInput" data-accept="image/*">Tải ảnh</button>
                            <button type="button" class="btn-sm btn-secondary" data-pick-target="heroBgInput" data-filter="image/">Thư viện</button>
                        </div>
                    </label>
                    <label class="form-field full">
                        Mô tả Hero (description)
                        <textarea data-path="description">${esc(c.description || "")}</textarea>
                    </label>
                </div>
            </section>

            <section class="panel">
                <h2>🎬 Video kỷ niệm &amp; Footer</h2>
                <div class="form-grid">
                    <label class="form-field">
                        Đường dẫn Video (video.src)
                        <div class="input-with-btn">
                            <input type="text" id="videoSrcInput" data-path="video.src" value="${esc(getByPath(c, "video.src", ""))}">
                            <button type="button" class="btn-sm btn-primary" data-upload-target="videoSrcInput" data-accept="video/*">Tải video</button>
                            <button type="button" class="btn-sm btn-secondary" data-pick-target="videoSrcInput" data-filter="video/">Thư viện</button>
                        </div>
                    </label>
                    <label class="form-field">
                        Ảnh bìa Video (video.poster)
                        <div class="input-with-btn">
                            <input type="text" id="videoPosterInput" data-path="video.poster" value="${esc(getByPath(c, "video.poster", ""))}">
                            <button type="button" class="btn-sm btn-primary" data-upload-target="videoPosterInput" data-accept="image/*">Tải ảnh</button>
                            <button type="button" class="btn-sm btn-secondary" data-pick-target="videoPosterInput" data-filter="image/">Thư viện</button>
                        </div>
                    </label>
                    <label class="form-field">
                        Tiêu đề Footer (footerTitle)
                        <input type="text" data-path="footerTitle" value="${esc(c.footerTitle || "")}">
                    </label>
                    <label class="form-field">
                        Biểu tượng Footer (footerSymbol)
                        <input type="text" data-path="footerSymbol" value="${esc(c.footerSymbol || "")}">
                    </label>
                    <label class="form-field full">
                        Trích dẫn Footer (footerQuote)
                        <input type="text" data-path="footerQuote" value="${esc(c.footerQuote || "")}">
                    </label>
                </div>
            </section>

            <section class="panel">
                <h2>🎨 Giao diện, Thông báo &amp; Bảo trì</h2>
                <div class="form-grid">
                    <label class="form-field">
                        Màu nhấn (accentColor)
                        <div class="input-with-btn">
                            <input type="color" id="accentColorPicker" value="${esc(getByPath(c, "appearance.accentColor", "#2563eb"))}">
                            <input type="text" id="accentColorText" data-path="appearance.accentColor" value="${esc(getByPath(c, "appearance.accentColor", "#2563eb"))}">
                        </div>
                    </label>
                    <label class="form-field">
                        Giao diện mặc định (defaultTheme)
                        <select data-path="appearance.defaultTheme">
                            <option value="light" ${getByPath(c, "appearance.defaultTheme", "light") === "light" ? "selected" : ""}>Sáng (Light)</option>
                            <option value="dark" ${getByPath(c, "appearance.defaultTheme", "light") === "dark" ? "selected" : ""}>Tối (Dark)</option>
                        </select>
                    </label>
                    <div class="form-field full">
                        <label class="checkbox-row">
                            <input type="checkbox" data-path="appearance.showPopups" ${getByPath(c, "appearance.showPopups", true) ? "checked" : ""}>
                            Hiện popup chào mừng &amp; tri ân khi khách truy cập lần đầu
                        </label>
                    </div>
                    <div class="form-field full">
                        <label class="checkbox-row">
                            <input type="checkbox" data-path="announcement.enabled" ${getByPath(c, "announcement.enabled", false) ? "checked" : ""}>
                            Bật thanh thông báo (Announcement Banner)
                        </label>
                        <input type="text" data-path="announcement.text" placeholder="Nội dung thông báo..." value="${esc(getByPath(c, "announcement.text", ""))}">
                    </div>
                    <div class="form-field full">
                        <label class="checkbox-row">
                            <input type="checkbox" data-path="maintenance.enabled" ${getByPath(c, "maintenance.enabled", false) ? "checked" : ""}>
                            Bật chế độ bảo trì (Maintenance Mode)
                        </label>
                    </div>
                    <label class="form-field">
                        Tiêu đề bảo trì
                        <input type="text" data-path="maintenance.title" value="${esc(getByPath(c, "maintenance.title", ""))}">
                    </label>
                    <label class="form-field">
                        Thông điệp bảo trì
                        <input type="text" data-path="maintenance.message" value="${esc(getByPath(c, "maintenance.message", ""))}">
                    </label>
                </div>
            </section>

            <section class="panel">
                <h2>📑 Tiêu đề &amp; Ẩn/Hiện các mục</h2>
                ${sectionRows}
            </section>
        `;

        const picker = root.querySelector("#accentColorPicker");
        const hexInput = root.querySelector("#accentColorText");
        picker.addEventListener("input", () => {
            hexInput.value = picker.value;
            setByPath(cmsData, "appearance.accentColor", picker.value);
            markDirty();
        });
        hexInput.addEventListener("input", () => {
            if (/^#[0-9a-fA-F]{6}$/.test(hexInput.value.trim())) {
                picker.value = hexInput.value.trim();
            }
        });
    }

    // =========================
    // RENDER: TEACHER & INTRO TAB
    // =========================

    function renderTeacherTab() {
        const root = document.querySelector("#tab-teacher");
        const t = cmsData.teacher || {};
        const intro = cmsData.websiteIntro || { parts: [] };
        const parts = Array.isArray(intro.parts) ? intro.parts : [];

        root.innerHTML = `
            <section class="panel" style="margin-top:0;">
                <h2>👩‍🏫 Giáo viên chủ nhiệm</h2>
                <div class="form-grid">
                    <label class="form-field">
                        Huy hiệu (badge)
                        <input type="text" data-path="teacher.badge" value="${esc(t.badge || "")}">
                    </label>
                    <label class="form-field">
                        Tiêu đề nhỏ (smallTitle)
                        <input type="text" data-path="teacher.smallTitle" value="${esc(t.smallTitle || "")}">
                    </label>
                    <label class="form-field">
                        Họ và tên (name)
                        <input type="text" data-path="teacher.name" value="${esc(t.name || "")}">
                    </label>
                    <label class="form-field">
                        Vai trò (role)
                        <input type="text" data-path="teacher.role" value="${esc(t.role || "")}">
                    </label>
                    <label class="form-field full">
                        Ảnh GVCN (image)
                        <div class="input-with-btn">
                            <input type="text" id="teacherImageInput" data-path="teacher.image" value="${esc(t.image || "")}">
                            <button type="button" class="btn-sm btn-primary" data-upload-target="teacherImageInput" data-accept="image/*">Tải ảnh</button>
                            <button type="button" class="btn-sm btn-secondary" data-pick-target="teacherImageInput" data-filter="image/">Thư viện</button>
                        </div>
                    </label>
                    <label class="form-field full">
                        Lời tri ân / Mô tả (description)
                        <textarea data-path="teacher.description">${esc(t.description || "")}</textarea>
                    </label>
                </div>
            </section>

            <section class="panel">
                <div class="panel-header">
                    <h2>📖 Popup Giới thiệu Web (websiteIntro)</h2>
                    <button type="button" class="btn-sm btn-primary" id="addIntroPartBtn">+ Thêm phần</button>
                </div>
                <div class="form-grid" style="margin-bottom:16px;">
                    <label class="form-field">
                        Tiêu đề nhỏ (smallTitle)
                        <input type="text" data-path="websiteIntro.smallTitle" value="${esc(intro.smallTitle || "")}">
                    </label>
                    <label class="form-field">
                        Tiêu đề chính (title)
                        <input type="text" data-path="websiteIntro.title" value="${esc(intro.title || "")}">
                    </label>
                </div>
                <div id="introPartsList">
                    ${parts.map((part, idx) => `
                        <div class="cms-item-card" data-intro-idx="${idx}">
                            <div class="cms-item-head">
                                <strong>Phần #${idx + 1}</strong>
                                <div class="btn-group">
                                    <button type="button" class="btn-sm btn-secondary" data-intro-action="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
                                    <button type="button" class="btn-sm btn-secondary" data-intro-action="down" data-idx="${idx}" ${idx === parts.length - 1 ? "disabled" : ""}>↓</button>
                                    <button type="button" class="btn-sm btn-danger" data-intro-action="delete" data-idx="${idx}">Xóa</button>
                                </div>
                            </div>
                            <div class="form-grid">
                                <label class="form-field">
                                    Tiêu đề
                                    <input type="text" data-intro-field="title" data-idx="${idx}" value="${esc(part.title || "")}">
                                </label>
                                <label class="form-field">
                                    Link (facebook / URL)
                                    <input type="text" data-intro-field="facebook" data-idx="${idx}" value="${esc(part.facebook || "")}">
                                </label>
                                <label class="form-field">
                                    Nhãn nút link (linkLabel)
                                    <input type="text" data-intro-field="linkLabel" data-idx="${idx}" value="${esc(part.linkLabel || "")}">
                                </label>
                                <label class="form-field full">
                                    Nội dung
                                    <textarea data-intro-field="text" data-idx="${idx}">${esc(part.text || "")}</textarea>
                                </label>
                            </div>
                        </div>
                    `).join("")}
                </div>
            </section>
        `;

        root.querySelector("#addIntroPartBtn").addEventListener("click", () => {
            if (!cmsData.websiteIntro) cmsData.websiteIntro = { parts: [] };
            if (!Array.isArray(cmsData.websiteIntro.parts)) cmsData.websiteIntro.parts = [];
            cmsData.websiteIntro.parts.push({ title: "Phần mới", text: "", facebook: "", linkLabel: "" });
            markDirty();
            renderTeacherTab();
        });

        root.querySelector("#introPartsList").addEventListener("input", e => {
            const el = e.target;
            const idx = Number(el.dataset.idx);
            const field = el.dataset.introField;
            if (!field || Number.isNaN(idx)) return;
            cmsData.websiteIntro.parts[idx][field] = el.value;
            markDirty();
        });

        root.querySelector("#introPartsList").addEventListener("click", e => {
            const btn = e.target.closest("button[data-intro-action]");
            if (!btn) return;
            const idx = Number(btn.dataset.idx);
            const action = btn.dataset.introAction;
            const list = cmsData.websiteIntro.parts;
            if (action === "up" && moveArrayItem(list, idx, -1)) {
                markDirty();
                renderTeacherTab();
            } else if (action === "down" && moveArrayItem(list, idx, 1)) {
                markDirty();
                renderTeacherTab();
            } else if (action === "delete") {
                list.splice(idx, 1);
                markDirty();
                renderTeacherTab();
            }
        });
    }

    // =========================
    // RENDER: MEMBERS TAB
    // =========================

    function renderMembersTab() {
        const root = document.querySelector("#tab-members");
        const members = Array.isArray(cmsData.members) ? cmsData.members : [];

        root.innerHTML = `
            <section class="panel" style="margin-top:0;">
                <div class="panel-header">
                    <h2>👥 Danh sách thành viên (${members.length})</h2>
                    <button type="button" class="btn-sm btn-primary" id="addMemberBtn">+ Thêm thành viên</button>
                </div>
                <div id="membersList">
                    ${members.map((m, idx) => `
                        <div class="cms-item-card">
                            <div class="cms-item-head">
                                <div style="display:flex;align-items:center;gap:10px;">
                                    ${m.image ? `<img class="cms-thumb" src="${esc(m.image)}" alt="${esc(m.name || "")}">` : ""}
                                    <strong>#${idx + 1} — ${esc(m.name || "Chưa đặt tên")}</strong>
                                </div>
                                <div class="btn-group">
                                    <button type="button" class="btn-sm btn-secondary" data-member-action="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
                                    <button type="button" class="btn-sm btn-secondary" data-member-action="down" data-idx="${idx}" ${idx === members.length - 1 ? "disabled" : ""}>↓</button>
                                    <button type="button" class="btn-sm btn-danger" data-member-action="delete" data-idx="${idx}">Xóa</button>
                                </div>
                            </div>
                            <div class="form-grid">
                                <label class="form-field">
                                    Họ tên (name)
                                    <input type="text" data-member-field="name" data-idx="${idx}" value="${esc(m.name || "")}">
                                </label>
                                <label class="form-field">
                                    Chức vụ / Vai trò (role)
                                    <input type="text" data-member-field="role" data-idx="${idx}" value="${esc(m.role || "")}">
                                </label>
                                <label class="form-field">
                                    Trạng thái ảnh (photoStatus)
                                    <input type="text" data-member-field="photoStatus" data-idx="${idx}" placeholder="VD: Chưa cập nhật ảnh" value="${esc(m.photoStatus || "")}">
                                </label>
                                <label class="form-field">
                                    Sở thích (hobby)
                                    <input type="text" data-member-field="hobby" data-idx="${idx}" value="${esc(m.hobby || "")}">
                                </label>
                                <label class="form-field full">
                                    Ảnh đại diện (image)
                                    <div class="input-with-btn">
                                        <input type="text" id="memberImg-${idx}" data-member-field="image" data-idx="${idx}" value="${esc(m.image || "")}">
                                        <button type="button" class="btn-sm btn-primary" data-member-action="upload" data-idx="${idx}">Tải ảnh</button>
                                        <button type="button" class="btn-sm btn-secondary" data-member-action="pick" data-idx="${idx}">Thư viện</button>
                                    </div>
                                </label>
                                <label class="form-field full">
                                    Lời nhắn (message)
                                    <textarea data-member-field="message" data-idx="${idx}">${esc(m.message || "")}</textarea>
                                </label>
                            </div>
                        </div>
                    `).join("") || `<p class="muted">Chưa có thành viên nào.</p>`}
                </div>
            </section>
        `;

        root.querySelector("#addMemberBtn").addEventListener("click", () => {
            if (!Array.isArray(cmsData.members)) cmsData.members = [];
            cmsData.members.unshift({ name: "Thành viên mới", role: "Thành viên", photoStatus: "", image: "", hobby: "", message: "" });
            markDirty();
            renderMembersTab();
        });

        root.querySelector("#membersList").addEventListener("input", e => {
            const el = e.target;
            const idx = Number(el.dataset.idx);
            const field = el.dataset.memberField;
            if (!field || Number.isNaN(idx)) return;
            cmsData.members[idx][field] = el.value;
            markDirty();
        });

        root.querySelector("#membersList").addEventListener("click", async e => {
            const btn = e.target.closest("button[data-member-action]");
            if (!btn) return;
            const idx = Number(btn.dataset.idx);
            const action = btn.dataset.memberAction;
            if (action === "up" && moveArrayItem(cmsData.members, idx, -1)) {
                markDirty();
                renderMembersTab();
            } else if (action === "down" && moveArrayItem(cmsData.members, idx, 1)) {
                markDirty();
                renderMembersTab();
            } else if (action === "delete") {
                const ok = await app().showConfirm({
                    title: "Xóa thành viên",
                    message: `Xóa "${cmsData.members[idx]?.name || "thành viên này"}"?`,
                    confirmText: "Xóa",
                    danger: true
                });
                if (!ok) return;
                cmsData.members.splice(idx, 1);
                markDirty();
                renderMembersTab();
            } else if (action === "upload") {
                pickLocalFileAndUpload("image/*", { compressImage: true }, url => {
                    cmsData.members[idx].image = url;
                    markDirty();
                    renderMembersTab();
                });
            } else if (action === "pick") {
                openMediaPicker(url => {
                    cmsData.members[idx].image = url;
                    markDirty();
                    renderMembersTab();
                }, "image/");
            }
        });
    }

    // =========================
    // RENDER: GALLERY TAB
    // =========================

    function normalizeGalleryItem(item) {
        if (typeof item === "string") return { url: item, caption: "" };
        if (item && typeof item === "object") return { url: item.url || "", caption: item.caption || "" };
        return { url: "", caption: "" };
    }

    function renderGalleryTab() {
        const root = document.querySelector("#tab-gallery");
        const gallery = Array.isArray(cmsData.gallery) ? cmsData.gallery : [];

        root.innerHTML = `
            <section class="panel" style="margin-top:0;">
                <div class="panel-header">
                    <h2>🖼️ Khoảnh khắc (${gallery.length} ảnh)</h2>
                    <div class="btn-group">
                        <label class="btn-sm btn-primary" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:7px;background:#2563eb;color:#fff;font-size:12px;font-weight:600;">
                            + Tải nhiều ảnh (WebP)
                            <input type="file" id="galleryMultiUpload" accept="image/*" multiple style="display:none;">
                        </label>
                        <button type="button" class="btn-sm btn-secondary" id="galleryPickBtn">Chọn từ thư viện</button>
                    </div>
                </div>
                <div id="galleryUploadStatus" class="hidden" style="margin-bottom:14px;">
                    <div id="galleryUploadText" style="font-size:13px;font-weight:600;"></div>
                    <div class="progress-wrap"><div id="galleryUploadBar" class="progress-bar"></div></div>
                </div>
                <div class="input-with-btn" style="margin-bottom:16px;">
                    <input type="text" id="galleryNewUrl" placeholder="Hoặc dán URL ảnh (assets/... hoặc https://...)">
                    <button type="button" class="btn-sm btn-primary" id="galleryAddUrlBtn">+ Thêm URL</button>
                </div>
                <div class="gallery-grid" id="galleryGrid">
                    ${gallery.map((raw, idx) => {
                        const item = normalizeGalleryItem(raw);
                        return `
                            <div class="gallery-card">
                                ${item.url ? `<img src="${esc(item.url)}" alt="${esc(item.caption || "Ảnh 9A2")}">` : `<div style="height:150px;display:flex;align-items:center;justify-content:center;background:#e2e8f0;border-radius:8px;" class="muted">Trống</div>`}
                                <input type="text" data-gallery-field="url" data-idx="${idx}" placeholder="URL ảnh" value="${esc(item.url)}">
                                <input type="text" data-gallery-field="caption" data-idx="${idx}" placeholder="Chú thích ảnh..." value="${esc(item.caption)}">
                                <div class="btn-group">
                                    <button type="button" class="btn-sm btn-secondary" data-gallery-action="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>←</button>
                                    <button type="button" class="btn-sm btn-secondary" data-gallery-action="down" data-idx="${idx}" ${idx === gallery.length - 1 ? "disabled" : ""}>→</button>
                                    <button type="button" class="btn-sm btn-danger" data-gallery-action="delete" data-idx="${idx}">Xóa</button>
                                </div>
                            </div>
                        `;
                    }).join("") || `<p class="muted">Chưa có ảnh nào.</p>`}
                </div>
            </section>
        `;

        root.querySelector("#galleryAddUrlBtn").addEventListener("click", () => {
            const urlInput = root.querySelector("#galleryNewUrl");
            const url = urlInput.value.trim();
            if (!url) return;
            if (!Array.isArray(cmsData.gallery)) cmsData.gallery = [];
            cmsData.gallery.unshift({ url, caption: "" });
            markDirty();
            renderGalleryTab();
        });

        root.querySelector("#galleryPickBtn").addEventListener("click", () => {
            openMediaPicker(url => {
                if (!Array.isArray(cmsData.gallery)) cmsData.gallery = [];
                cmsData.gallery.unshift({ url, caption: "" });
                markDirty();
                renderGalleryTab();
            }, "image/");
        });

        root.querySelector("#galleryMultiUpload").addEventListener("change", async e => {
            const files = Array.from(e.target.files || []);
            if (files.length === 0) return;

            const statusBox = root.querySelector("#galleryUploadStatus");
            const statusText = root.querySelector("#galleryUploadText");
            const bar = root.querySelector("#galleryUploadBar");
            statusBox.classList.remove("hidden");

            let uploaded = 0;
            for (const file of files) {
                try {
                    statusText.textContent = `Đang nén & tải (${uploaded + 1}/${files.length}): ${file.name}`;
                    const url = await uploadFileToMedia(file, {
                        compressImage: true,
                        onProgress: pct => {
                            const overall = Math.round(((uploaded + pct / 100) / files.length) * 100);
                            bar.style.width = `${overall}%`;
                        }
                    });
                    if (!Array.isArray(cmsData.gallery)) cmsData.gallery = [];
                    cmsData.gallery.unshift({ url, caption: "" });
                    uploaded++;
                } catch (err) {
                    app().showToast(`Lỗi tải "${file.name}": ${err.message}`, "error");
                }
            }

            if (uploaded > 0) {
                markDirty();
                app().showToast(`Đã tải lên ${uploaded}/${files.length} ảnh.`, "success");
            }
            renderGalleryTab();
        });

        root.querySelector("#galleryGrid").addEventListener("input", e => {
            const el = e.target;
            const idx = Number(el.dataset.idx);
            const field = el.dataset.galleryField;
            if (!field || Number.isNaN(idx)) return;
            const current = normalizeGalleryItem(cmsData.gallery[idx]);
            current[field] = el.value;
            cmsData.gallery[idx] = current;
            markDirty();
        });

        root.querySelector("#galleryGrid").addEventListener("click", e => {
            const btn = e.target.closest("button[data-gallery-action]");
            if (!btn) return;
            const idx = Number(btn.dataset.idx);
            const action = btn.dataset.galleryAction;
            if (action === "up" && moveArrayItem(cmsData.gallery, idx, -1)) {
                markDirty();
                renderGalleryTab();
            } else if (action === "down" && moveArrayItem(cmsData.gallery, idx, 1)) {
                markDirty();
                renderGalleryTab();
            } else if (action === "delete") {
                cmsData.gallery.splice(idx, 1);
                markDirty();
                renderGalleryTab();
            }
        });
    }

    // =========================
    // RENDER: TIMELINE TAB
    // =========================

    function inferMediaTypeFromUrl(url) {
        return /\.(mp4|webm|ogg|ogv|mov|m4v)(?:$|[?#])/i.test(String(url || "").trim())
            ? "video"
            : "image";
    }

    function normalizeTimelineMedia(item) {
        const result = [];
        const seen = new Set();

        const pushEntry = (entry, defaultType = "image") => {
            if (!entry) return;
            let url = "";
            let type = defaultType;
            if (typeof entry === "string") {
                url = entry.trim();
                type = defaultType === "video" ? "video" : inferMediaTypeFromUrl(url);
            } else if (isPlainObject(entry)) {
                url = String(entry.url || "").trim();
                type = entry.type === "video"
                    ? "video"
                    : (entry.type === "image" ? "image" : (defaultType === "video" ? "video" : inferMediaTypeFromUrl(url)));
            }
            if (!url || seen.has(url)) return;
            seen.add(url);
            result.push({ url, type });
        };

        if (Array.isArray(item?.media)) {
            item.media.forEach(entry => pushEntry(entry, "image"));
        }
        if (Array.isArray(item?.images)) {
            item.images.forEach(entry => pushEntry(entry, "image"));
        }
        if (Array.isArray(item?.videos)) {
            item.videos.forEach(entry => pushEntry(entry, "video"));
        }
        if (typeof item?.image === "string" && item.image.trim()) {
            pushEntry(item.image, "image");
        }

        return result;
    }

    function saveTimelineMedia(idx, list) {
        cmsData.timeline[idx].media = list;
        delete cmsData.timeline[idx].images;
        delete cmsData.timeline[idx].videos;
        delete cmsData.timeline[idx].image;
    }

    function renderTimelineTab() {
        const root = document.querySelector("#tab-timeline");
        const items = Array.isArray(cmsData.timeline) ? cmsData.timeline : [];

        root.innerHTML = `
            <section class="panel" style="margin-top:0;">
                <div class="panel-header">
                    <h2>📅 Dòng thời gian (${items.length} mốc)</h2>
                    <button type="button" class="btn-sm btn-primary" id="addTimelineBtn">+ Thêm mốc</button>
                </div>
                <div id="timelineList">
                    ${items.map((item, idx) => {
                        const tlMedia = normalizeTimelineMedia(item);
                        return `
                        <div class="cms-item-card">
                            <div class="cms-item-head">
                                <strong>#${idx + 1} — ${esc(item.title || "Mốc mới")}</strong>
                                <div class="btn-group">
                                    <button type="button" class="btn-sm btn-secondary" data-tl-action="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
                                    <button type="button" class="btn-sm btn-secondary" data-tl-action="down" data-idx="${idx}" ${idx === items.length - 1 ? "disabled" : ""}>↓</button>
                                    <button type="button" class="btn-sm btn-danger" data-tl-action="delete" data-idx="${idx}">Xóa</button>
                                </div>
                            </div>
                            <div class="form-grid">
                                <label class="form-field">
                                    Thời gian (date)
                                    <input type="text" data-tl-field="date" data-idx="${idx}" value="${esc(item.date || "")}">
                                </label>
                                <label class="form-field">
                                    Tiêu đề (title)
                                    <input type="text" data-tl-field="title" data-idx="${idx}" value="${esc(item.title || "")}">
                                </label>
                                <label class="form-field full">
                                    Nội dung (text)
                                    <textarea data-tl-field="text" data-idx="${idx}">${esc(item.text || "")}</textarea>
                                </label>
                                <div class="form-field full">
                                    <span>Ảnh &amp; Video đính kèm (${tlMedia.length})</span>
                                    ${tlMedia.length ? `
                                        <div style="display:flex;flex-wrap:wrap;gap:10px;margin:8px 0;">
                                            ${tlMedia.map((m, mediaIdx) => `
                                                <div style="width:120px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:6px;display:flex;flex-direction:column;gap:5px;">
                                                    ${m.type === "video"
                                                        ? `<div style="position:relative;width:100%;height:74px;border-radius:6px;overflow:hidden;background:#0f172a;"><video src="${esc(m.url)}" muted playsinline preload="metadata" style="width:100%;height:100%;object-fit:cover;display:block;"></video><span style="position:absolute;top:4px;left:4px;background:rgba(15,23,42,0.82);color:#fff;font-size:10px;font-weight:700;padding:2px 6px;border-radius:999px;">🎬 Video</span></div>`
                                                        : `<img src="${esc(m.url)}" alt="" style="width:100%;height:74px;object-fit:cover;border-radius:6px;display:block;">`
                                                    }
                                                    <div class="btn-group" style="justify-content:space-between;">
                                                        <button type="button" class="btn-sm btn-secondary" data-tl-media-action="up" data-idx="${idx}" data-media-idx="${mediaIdx}" ${mediaIdx === 0 ? "disabled" : ""}>←</button>
                                                        <button type="button" class="btn-sm btn-secondary" data-tl-media-action="down" data-idx="${idx}" data-media-idx="${mediaIdx}" ${mediaIdx === tlMedia.length - 1 ? "disabled" : ""}>→</button>
                                                        <button type="button" class="btn-sm btn-danger" data-tl-media-action="delete" data-idx="${idx}" data-media-idx="${mediaIdx}">×</button>
                                                    </div>
                                                </div>
                                            `).join("")}
                                        </div>
                                    ` : `<div class="muted" style="margin:4px 0 8px;">Chưa có ảnh hoặc video nào cho mốc này.</div>`}
                                    <div id="tlUploadStatus-${idx}" class="hidden" style="margin:6px 0 10px;">
                                        <div id="tlUploadText-${idx}" style="font-size:12px;font-weight:600;"></div>
                                        <div class="progress-wrap"><div id="tlUploadBar-${idx}" class="progress-bar"></div></div>
                                    </div>
                                    <div class="btn-group" style="flex-wrap:wrap;gap:8px;align-items:center;">
                                        <label class="btn-sm btn-primary" style="cursor:pointer;display:inline-flex;align-items:center;gap:4px;padding:7px 12px;border-radius:7px;background:#2563eb;color:#fff;font-size:12px;font-weight:600;">
                                            + Tải ảnh (WebP)
                                            <input type="file" accept="image/*" multiple data-tl-upload="${idx}" data-tl-upload-type="image" style="display:none;">
                                        </label>
                                        <label class="btn-sm btn-primary" style="cursor:pointer;display:inline-flex;align-items:center;gap:4px;padding:7px 12px;border-radius:7px;background:#7c3aed;color:#fff;font-size:12px;font-weight:600;">
                                            + Tải video
                                            <input type="file" accept="video/mp4,video/webm,video/quicktime,video/ogg,video/*" multiple data-tl-upload="${idx}" data-tl-upload-type="video" style="display:none;">
                                        </label>
                                        <button type="button" class="btn-sm btn-secondary" data-tl-action="pick-media" data-idx="${idx}">Thư viện</button>
                                        <div class="input-with-btn" style="flex:1;min-width:240px;">
                                            <input type="text" data-tl-url-input="${idx}" placeholder="Dán URL ảnh hoặc video...">
                                            <select data-tl-url-type="${idx}" style="width:auto;padding:6px 8px;font-size:12px;">
                                                <option value="auto">Tự động</option>
                                                <option value="image">Ảnh</option>
                                                <option value="video">Video</option>
                                            </select>
                                            <button type="button" class="btn-sm btn-secondary" data-tl-action="add-url" data-idx="${idx}">+ Thêm URL</button>
                                        </div>
                                    </div>
                                    <div class="muted" style="font-size:12px;margin-top:6px;">Ảnh sẽ tự nén WebP; video hỗ trợ MP4, WebM, MOV (tối đa 15 MB/file).</div>
                                </div>
                            </div>
                        </div>
                    `;
                    }).join("") || `<p class="muted">Chưa có mốc thời gian nào.</p>`}
                </div>
            </section>
        `;

        root.querySelector("#addTimelineBtn").addEventListener("click", () => {
            if (!Array.isArray(cmsData.timeline)) cmsData.timeline = [];
            cmsData.timeline.unshift({ date: "", title: "Sự kiện mới", text: "", media: [] });
            markDirty();
            renderTimelineTab();
        });

        root.querySelector("#timelineList").addEventListener("input", e => {
            const el = e.target;
            const idx = Number(el.dataset.idx);
            const field = el.dataset.tlField;
            if (!field || Number.isNaN(idx)) return;
            cmsData.timeline[idx][field] = el.value;
            markDirty();
        });

        root.querySelector("#timelineList").addEventListener("change", async e => {
            const input = e.target;
            if (input.dataset.tlUpload === undefined) return;
            const idx = Number(input.dataset.tlUpload);
            const files = Array.from(input.files || []);
            if (!files.length || Number.isNaN(idx)) return;

            const statusBox = root.querySelector(`#tlUploadStatus-${idx}`);
            const statusText = root.querySelector(`#tlUploadText-${idx}`);
            const bar = root.querySelector(`#tlUploadBar-${idx}`);
            if (statusBox) statusBox.classList.remove("hidden");

            const tlMedia = normalizeTimelineMedia(cmsData.timeline[idx]);
            let uploaded = 0;
            for (const file of files) {
                const isVideo = inferMimeType(file).startsWith("video/") || input.dataset.tlUploadType === "video";
                try {
                    if (statusText) {
                        statusText.textContent = `Đang tải (${uploaded + 1}/${files.length}): ${file.name}`;
                    }
                    const url = await uploadFileToMedia(file, {
                        compressImage: !isVideo,
                        onProgress: pct => {
                            if (!bar) return;
                            const overall = Math.round(((uploaded + pct / 100) / files.length) * 100);
                            bar.style.width = `${overall}%`;
                        }
                    });
                    tlMedia.push({ url, type: isVideo ? "video" : "image" });
                    uploaded++;
                } catch (err) {
                    app().showToast(`Lỗi tải "${file.name}": ${err.message}`, "error");
                }
            }

            if (uploaded > 0) {
                saveTimelineMedia(idx, tlMedia);
                markDirty();
                app().showToast(`Đã thêm ${uploaded} ảnh/video vào mốc thời gian.`, "success");
                renderTimelineTab();
            } else {
                if (statusBox) statusBox.classList.add("hidden");
                input.value = "";
            }
        });

        root.querySelector("#timelineList").addEventListener("click", e => {
            const mediaBtn = e.target.closest("button[data-tl-media-action]");
            if (mediaBtn) {
                const idx = Number(mediaBtn.dataset.idx);
                const mediaIdx = Number(mediaBtn.dataset.mediaIdx);
                const action = mediaBtn.dataset.tlMediaAction;
                const tlMedia = normalizeTimelineMedia(cmsData.timeline[idx]);
                if (action === "up" && moveArrayItem(tlMedia, mediaIdx, -1)) {
                    saveTimelineMedia(idx, tlMedia);
                    markDirty();
                    renderTimelineTab();
                } else if (action === "down" && moveArrayItem(tlMedia, mediaIdx, 1)) {
                    saveTimelineMedia(idx, tlMedia);
                    markDirty();
                    renderTimelineTab();
                } else if (action === "delete") {
                    tlMedia.splice(mediaIdx, 1);
                    saveTimelineMedia(idx, tlMedia);
                    markDirty();
                    renderTimelineTab();
                }
                return;
            }

            const btn = e.target.closest("button[data-tl-action]");
            if (!btn) return;
            const idx = Number(btn.dataset.idx);
            const action = btn.dataset.tlAction;
            if (action === "up" && moveArrayItem(cmsData.timeline, idx, -1)) {
                markDirty();
                renderTimelineTab();
            } else if (action === "down" && moveArrayItem(cmsData.timeline, idx, 1)) {
                markDirty();
                renderTimelineTab();
            } else if (action === "delete") {
                cmsData.timeline.splice(idx, 1);
                markDirty();
                renderTimelineTab();
            } else if (action === "pick-media") {
                openMediaPicker((url, chosen) => {
                    const tlMedia = normalizeTimelineMedia(cmsData.timeline[idx]);
                    const type = String(chosen?.mimeType || "").startsWith("video/")
                        ? "video"
                        : inferMediaTypeFromUrl(url);
                    tlMedia.push({ url, type });
                    saveTimelineMedia(idx, tlMedia);
                    markDirty();
                    renderTimelineTab();
                }, ["image/", "video/"]);
            } else if (action === "add-url") {
                const urlEl = root.querySelector(`input[data-tl-url-input="${idx}"]`);
                const typeEl = root.querySelector(`select[data-tl-url-type="${idx}"]`);
                const url = urlEl ? urlEl.value.trim() : "";
                if (!url) return;
                let type = typeEl ? typeEl.value : "auto";
                if (type === "auto") {
                    const matched = mediaItems.find(it => it.url === url);
                    if (matched) {
                        type = String(matched.mimeType || "").startsWith("video/") ? "video" : "image";
                    } else {
                        type = inferMediaTypeFromUrl(url);
                    }
                }
                const tlMedia = normalizeTimelineMedia(cmsData.timeline[idx]);
                tlMedia.push({ url, type: type === "video" ? "video" : "image" });
                saveTimelineMedia(idx, tlMedia);
                markDirty();
                renderTimelineTab();
            }
        });
    }

    // =========================
    // RENDER: WISHES TAB
    // =========================

    function isPendingWish(wish) {
        const txt = String(wish?.text || "").trim().toLowerCase();
        return !txt || txt.includes("chờ cập nhật") || txt.includes("wait me");
    }

    function renderWishesTab() {
        const root = document.querySelector("#tab-wishes");
        const wishes = Array.isArray(cmsData.wishes) ? cmsData.wishes : [];

        root.innerHTML = `
            <section class="panel" style="margin-top:0;">
                <div class="panel-header">
                    <h2>💌 Lời nhắn nhủ (${wishes.length})</h2>
                    <div class="btn-group">
                        <input type="search" id="wishesSearchInput" class="search-input" placeholder="Tìm theo tên..." value="${esc(wishesSearchQuery)}">
                        <label class="checkbox-row">
                            <input type="checkbox" id="wishesPendingCheck" ${wishesPendingOnly ? "checked" : ""}>
                            Chỉ hiện mục chờ cập nhật
                        </label>
                        <button type="button" class="btn-sm btn-primary" id="addWishBtn">+ Thêm lời nhắn</button>
                    </div>
                </div>
                <div id="wishesList"></div>
            </section>
        `;

        const listEl = root.querySelector("#wishesList");

        function renderWishItems() {
            const q = wishesSearchQuery.trim().toLowerCase();
            const entries = wishes
                .map((w, idx) => ({ w, idx }))
                .filter(({ w }) => {
                    if (q && !String(w.name || "").toLowerCase().includes(q)) return false;
                    if (wishesPendingOnly && !isPendingWish(w)) return false;
                    return true;
                });

            listEl.innerHTML = entries.map(({ w, idx }) => `
                <div class="cms-item-card">
                    <div class="cms-item-head">
                        <strong>#${idx + 1} — ${esc(w.name || "Ẩn danh")}</strong>
                        <div class="btn-group">
                            <button type="button" class="btn-sm btn-secondary" data-wish-action="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
                            <button type="button" class="btn-sm btn-secondary" data-wish-action="down" data-idx="${idx}" ${idx === wishes.length - 1 ? "disabled" : ""}>↓</button>
                            <button type="button" class="btn-sm btn-danger" data-wish-action="delete" data-idx="${idx}">Xóa</button>
                        </div>
                    </div>
                    <div class="form-grid">
                        <label class="form-field">
                            Người gửi (name)
                            <input type="text" data-wish-field="name" data-idx="${idx}" value="${esc(w.name || "")}">
                        </label>
                        <label class="form-field full">
                            Nội dung lời nhắn (text)
                            <textarea data-wish-field="text" data-idx="${idx}">${esc(w.text || "")}</textarea>
                        </label>
                    </div>
                </div>
            `).join("") || `<p class="muted">Không có lời nhắn phù hợp.</p>`;
        }

        renderWishItems();

        root.querySelector("#wishesSearchInput").addEventListener("input", e => {
            wishesSearchQuery = e.target.value;
            renderWishItems();
        });
        root.querySelector("#wishesPendingCheck").addEventListener("change", e => {
            wishesPendingOnly = e.target.checked;
            renderWishItems();
        });
        root.querySelector("#addWishBtn").addEventListener("click", () => {
            if (!Array.isArray(cmsData.wishes)) cmsData.wishes = [];
            cmsData.wishes.unshift({ name: "", text: "" });
            markDirty();
            renderWishesTab();
        });

        listEl.addEventListener("input", e => {
            const el = e.target;
            const idx = Number(el.dataset.idx);
            const field = el.dataset.wishField;
            if (!field || Number.isNaN(idx)) return;
            cmsData.wishes[idx][field] = el.value;
            markDirty();
        });

        listEl.addEventListener("click", e => {
            const btn = e.target.closest("button[data-wish-action]");
            if (!btn) return;
            const idx = Number(btn.dataset.idx);
            const action = btn.dataset.wishAction;
            if (action === "up" && moveArrayItem(cmsData.wishes, idx, -1)) {
                markDirty();
                renderWishesTab();
            } else if (action === "down" && moveArrayItem(cmsData.wishes, idx, 1)) {
                markDirty();
                renderWishesTab();
            } else if (action === "delete") {
                cmsData.wishes.splice(idx, 1);
                markDirty();
                renderWishesTab();
            }
        });
    }

    // =========================
    // RENDER: MUSIC TAB
    // =========================

    function renderMusicTab() {
        const root = document.querySelector("#tab-music");
        const tracks = Array.isArray(cmsData.music) ? cmsData.music : [];

        root.innerHTML = `
            <section class="panel" style="margin-top:0;">
                <div class="panel-header">
                    <h2>🎵 Danh sách nhạc (${tracks.length} bài)</h2>
                    <button type="button" class="btn-sm btn-primary" id="addMusicBtn">+ Thêm bài hát</button>
                </div>
                <div id="musicUploadStatus" class="hidden" style="margin-bottom:14px;">
                    <div id="musicUploadText" style="font-size:13px;font-weight:600;"></div>
                    <div class="progress-wrap"><div id="musicUploadBar" class="progress-bar"></div></div>
                </div>
                <div id="musicList">
                    ${tracks.map((track, idx) => `
                        <div class="cms-item-card">
                            <div class="cms-item-head">
                                <div style="display:flex;align-items:center;gap:10px;">
                                    ${track.cover ? `<img class="cms-thumb" src="${esc(track.cover)}" alt="${esc(track.name || "")}">` : ""}
                                    <strong>#${idx + 1} — ${esc(track.name || "Bài hát mới")}</strong>
                                </div>
                                <div class="btn-group">
                                    <button type="button" class="btn-sm btn-secondary" data-music-action="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""}>↑</button>
                                    <button type="button" class="btn-sm btn-secondary" data-music-action="down" data-idx="${idx}" ${idx === tracks.length - 1 ? "disabled" : ""}>↓</button>
                                    <button type="button" class="btn-sm btn-danger" data-music-action="delete" data-idx="${idx}">Xóa</button>
                                </div>
                            </div>
                            <div class="form-grid">
                                <label class="form-field full">
                                    Tên bài hát (name)
                                    <input type="text" data-music-field="name" data-idx="${idx}" value="${esc(track.name || "")}">
                                </label>
                                <label class="form-field">
                                    File nhạc (file)
                                    <div class="input-with-btn">
                                        <input type="text" data-music-field="file" data-idx="${idx}" value="${esc(track.file || "")}">
                                        <button type="button" class="btn-sm btn-primary" data-music-action="upload-audio" data-idx="${idx}">Tải nhạc</button>
                                        <button type="button" class="btn-sm btn-secondary" data-music-action="pick-audio" data-idx="${idx}">Thư viện</button>
                                    </div>
                                </label>
                                <label class="form-field">
                                    Ảnh bìa (cover)
                                    <div class="input-with-btn">
                                        <input type="text" data-music-field="cover" data-idx="${idx}" value="${esc(track.cover || "")}">
                                        <button type="button" class="btn-sm btn-primary" data-music-action="upload-cover" data-idx="${idx}">Tải ảnh</button>
                                        <button type="button" class="btn-sm btn-secondary" data-music-action="pick-cover" data-idx="${idx}">Thư viện</button>
                                    </div>
                                </label>
                                ${track.file ? `
                                    <div class="form-field full">
                                        <audio controls preload="none" src="${esc(track.file)}" style="width:100%;"></audio>
                                    </div>
                                ` : ""}
                            </div>
                        </div>
                    `).join("") || `<p class="muted">Chưa có bài hát nào.</p>`}
                </div>
            </section>
        `;

        root.querySelector("#addMusicBtn").addEventListener("click", () => {
            if (!Array.isArray(cmsData.music)) cmsData.music = [];
            cmsData.music.unshift({ name: "Bài hát mới", file: "", cover: "" });
            markDirty();
            renderMusicTab();
        });

        root.querySelector("#musicList").addEventListener("input", e => {
            const el = e.target;
            const idx = Number(el.dataset.idx);
            const field = el.dataset.musicField;
            if (!field || Number.isNaN(idx)) return;
            cmsData.music[idx][field] = el.value;
            markDirty();
        });

        root.querySelector("#musicList").addEventListener("click", e => {
            const btn = e.target.closest("button[data-music-action]");
            if (!btn) return;
            const idx = Number(btn.dataset.idx);
            const action = btn.dataset.musicAction;

            if (action === "up" && moveArrayItem(cmsData.music, idx, -1)) {
                markDirty();
                renderMusicTab();
            } else if (action === "down" && moveArrayItem(cmsData.music, idx, 1)) {
                markDirty();
                renderMusicTab();
            } else if (action === "delete") {
                cmsData.music.splice(idx, 1);
                markDirty();
                renderMusicTab();
            } else if (action === "upload-audio") {
                const input = document.createElement("input");
                input.type = "file";
                input.accept = "audio/*";
                input.onchange = async () => {
                    const file = input.files && input.files[0];
                    if (!file) return;
                    const statusBox = root.querySelector("#musicUploadStatus");
                    const statusText = root.querySelector("#musicUploadText");
                    const bar = root.querySelector("#musicUploadBar");
                    statusBox.classList.remove("hidden");
                    statusText.textContent = `Đang tải lên "${file.name}"...`;
                    bar.style.width = "0%";
                    try {
                        const url = await uploadFileToMedia(file, {
                            compressImage: false,
                            onProgress: pct => { bar.style.width = `${pct}%`; }
                        });
                        cmsData.music[idx].file = url;
                        markDirty();
                        app().showToast("Đã tải file nhạc lên.", "success");
                        renderMusicTab();
                    } catch (err) {
                        app().showToast(err.message, "error");
                        statusBox.classList.add("hidden");
                    }
                };
                input.click();
            } else if (action === "pick-audio") {
                openMediaPicker(url => {
                    cmsData.music[idx].file = url;
                    markDirty();
                    renderMusicTab();
                }, "audio/");
            } else if (action === "upload-cover") {
                pickLocalFileAndUpload("image/*", { compressImage: true }, url => {
                    cmsData.music[idx].cover = url;
                    markDirty();
                    renderMusicTab();
                });
            } else if (action === "pick-cover") {
                openMediaPicker(url => {
                    cmsData.music[idx].cover = url;
                    markDirty();
                    renderMusicTab();
                }, "image/");
            }
        });
    }

    // =========================
    // RENDER: MEDIA & BACKUP TAB
    // =========================

    async function renderMediaTab() {
        const root = document.querySelector("#tab-media");

        root.innerHTML = `
            <section class="panel" style="margin-top:0;">
                <div class="panel-header">
                    <h2>💾 Sao lưu &amp; Khôi phục cấu hình</h2>
                </div>
                <div class="btn-group">
                    <button type="button" class="btn-primary" id="exportJsonBtn">⬇️ Xuất JSON sao lưu</button>
                    <label class="btn-secondary" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:9px 14px;border-radius:10px;background:#e2e8f0;color:#18212f;font-size:14px;font-weight:600;">
                        ⬆️ Nhập JSON
                        <input type="file" id="importJsonInput" accept="application/json,.json" style="display:none;">
                    </label>
                    <button type="button" class="btn-danger" id="resetDefaultBtn">♻️ Khôi phục mặc định (DELETE)</button>
                </div>
            </section>

            <section class="panel">
                <div class="panel-header">
                    <h2>🗂️ Thư viện Media D1</h2>
                    <button type="button" class="btn-sm btn-secondary" id="refreshMediaBtn">↻ Làm mới</button>
                </div>
                <div id="mediaLibraryGrid" class="media-grid">
                    <span class="muted">Đang tải...</span>
                </div>
            </section>
        `;

        root.querySelector("#exportJsonBtn").addEventListener("click", () => {
            const blob = new Blob([JSON.stringify(cmsData, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `9a2-cms-backup-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
        });

        root.querySelector("#importJsonInput").addEventListener("change", async e => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            try {
                const text = await file.text();
                const parsed = JSON.parse(text);
                if (!isPlainObject(parsed)) {
                    throw new Error("File JSON không hợp lệ (cần object gốc).");
                }
                const ok = await app().showConfirm({
                    title: "Nhập cấu hình JSON",
                    message: "Thay thế dữ liệu đang chỉnh sửa bằng nội dung từ file JSON? (Bạn vẫn cần bấm 'Lưu lên web chính' để áp dụng)",
                    confirmText: "Nhập dữ liệu",
                    danger: false
                });
                if (!ok) return;
                cmsData = deepMerge(getDefaultConfig(), parsed);
                markDirty();
                renderAllCmsTabs();
                app().showToast("Đã nhập JSON. Hãy bấm 'Lưu lên web chính' để lưu.", "success");
            } catch (err) {
                app().showToast(err.message, "error");
            }
        });

        root.querySelector("#resetDefaultBtn").addEventListener("click", async () => {
            const ok = await app().showConfirm({
                title: "Khôi phục mặc định",
                message: "Xóa toàn bộ cấu hình CMS trên máy chủ (DELETE /api/content) và quay về dữ liệu mặc định?",
                confirmText: "Khôi phục mặc định",
                danger: true
            });
            if (!ok) return;
            try {
                const res = await fetch("/api/content", {
                    method: "DELETE",
                    headers: { Authorization: `Bearer ${app().getToken()}` }
                });
                const data = await app().parseJsonSafe(res);
                if (!res.ok || !data.ok) throw new Error(data.error || "Không thể khôi phục mặc định.");
                cmsData = getDefaultConfig();
                setDirty(false);
                renderAllCmsTabs();
                app().showToast("Đã khôi phục cấu hình mặc định.", "success");
            } catch (err) {
                app().showToast(err.message, "error");
            }
        });

        root.querySelector("#refreshMediaBtn").addEventListener("click", loadMediaGrid);
        await loadMediaGrid();
    }

    async function loadMediaGrid() {
        const grid = document.querySelector("#mediaLibraryGrid");
        if (!grid) return;
        grid.innerHTML = `<span class="muted">Đang tải...</span>`;
        try {
            const items = await fetchMediaList();
            if (items.length === 0) {
                grid.innerHTML = `<span class="muted">Chưa có file media nào trong D1.</span>`;
                return;
            }
            grid.innerHTML = items.map(item => {
                const isImg = String(item.mimeType || "").startsWith("image/");
                const isAudio = String(item.mimeType || "").startsWith("audio/");
                const preview = isImg
                    ? `<img src="${esc(item.url)}" alt="${esc(item.filename)}">`
                    : (isAudio ? "🎵" : "🎬");
                return `
                    <div class="media-card">
                        <div class="media-preview">${preview}</div>
                        <div style="font-size:13px;font-weight:600;word-break:break-all;">${esc(item.filename)}</div>
                        <div class="muted" style="font-size:12px;">${esc(item.mimeType)} · ${formatBytes(item.size)}</div>
                        <div class="btn-group">
                            <button type="button" class="btn-sm btn-secondary" data-media-copy="${esc(item.url)}">Copy URL</button>
                            <button type="button" class="btn-sm btn-danger" data-media-del="${esc(item.id)}" data-media-name="${esc(item.filename)}">Xóa</button>
                        </div>
                    </div>
                `;
            }).join("");

            grid.onclick = async e => {
                const copyBtn = e.target.closest("button[data-media-copy]");
                if (copyBtn) {
                    try {
                        await navigator.clipboard.writeText(copyBtn.dataset.mediaCopy);
                        app().showToast("Đã copy URL.", "success", 2000);
                    } catch {
                        app().showToast("Không thể copy tự động.", "warning");
                    }
                    return;
                }
                const delBtn = e.target.closest("button[data-media-del]");
                if (delBtn) {
                    const id = delBtn.dataset.mediaDel;
                    const name = delBtn.dataset.mediaName;
                    const ok = await app().showConfirm({
                        title: "Xóa file media",
                        message: `Xóa vĩnh viễn "${name}" khỏi D1?`,
                        confirmText: "Xóa",
                        danger: true
                    });
                    if (!ok) return;
                    try {
                        const res = await fetch(`/api/media?id=${encodeURIComponent(id)}`, {
                            method: "DELETE",
                            headers: { Authorization: `Bearer ${app().getToken()}` }
                        });
                        const data = await app().parseJsonSafe(res);
                        if (!res.ok || !data.ok) throw new Error(data.error || "Không thể xóa media.");
                        app().showToast("Đã xóa media.", "success");
                        await loadMediaGrid();
                    } catch (err) {
                        app().showToast(err.message, "error");
                    }
                }
            };
        } catch (err) {
            grid.innerHTML = `<span class="muted">${esc(err.message)}</span>`;
        }
    }

    // =========================
    // GLOBAL DELEGATED HANDLERS FOR DATA-PATH / UPLOAD / PICKER
    // =========================

    function bindGlobalCmsEvents() {
        const dashboard = document.querySelector("#dashboard");

        dashboard.addEventListener("input", e => {
            const el = e.target;
            const path = el.dataset?.path;
            if (!path || !cmsData || el.type === "checkbox") return;
            setByPath(cmsData, path, el.value);
            markDirty();
        });

        dashboard.addEventListener("change", e => {
            const el = e.target;
            const path = el.dataset?.path;
            if (!path || !cmsData) return;
            if (el.type === "checkbox") {
                setByPath(cmsData, path, el.checked);
                markDirty();
            } else if (el.tagName === "SELECT") {
                setByPath(cmsData, path, el.value);
                markDirty();
            }
        });

        dashboard.addEventListener("click", e => {
            const upBtn = e.target.closest("button[data-upload-target]");
            if (upBtn) {
                const input = document.getElementById(upBtn.dataset.uploadTarget);
                const accept = upBtn.dataset.accept || "*/*";
                const isImg = accept.startsWith("image/");
                pickLocalFileAndUpload(accept, { compressImage: isImg }, url => {
                    if (!input) return;
                    input.value = url;
                    if (input.dataset.path) {
                        setByPath(cmsData, input.dataset.path, url);
                        markDirty();
                    }
                });
                return;
            }

            const pickBtn = e.target.closest("button[data-pick-target]");
            if (pickBtn) {
                const input = document.getElementById(pickBtn.dataset.pickTarget);
                const filter = pickBtn.dataset.filter || "";
                openMediaPicker(url => {
                    if (!input) return;
                    input.value = url;
                    if (input.dataset.path) {
                        setByPath(cmsData, input.dataset.path, url);
                        markDirty();
                    }
                }, filter);
            }
        });

        document.querySelector("#mediaPickerCloseBtn").addEventListener("click", () => {
            document.querySelector("#mediaPickerModal").classList.add("hidden");
        });
        document.querySelector("#mediaPickerModal").addEventListener("click", e => {
            if (e.target.id === "mediaPickerModal") {
                e.target.classList.add("hidden");
            }
        });

        document.querySelector("#cmsSaveBtn").addEventListener("click", saveCmsContent);
        document.querySelector("#cmsReloadBtn").addEventListener("click", async () => {
            if (isDirty) {
                const ok = await app().showConfirm({
                    title: "Tải lại dữ liệu CMS",
                    message: "Bạn có thay đổi chưa lưu. Tải lại sẽ bỏ các thay đổi đó?",
                    confirmText: "Tải lại",
                    danger: true
                });
                if (!ok) return;
            }
            await loadCmsContent();
            app().showToast("Đã tải lại dữ liệu CMS.", "info", 2000);
        });
    }

    function renderAllCmsTabs() {
        renderSettingsTab();
        renderTeacherTab();
        renderMembersTab();
        renderGalleryTab();
        renderTimelineTab();
        renderWishesTab();
        renderMusicTab();
        renderMediaTab();
    }

    async function loadCmsContent() {
        const defaults = getDefaultConfig();
        try {
            const res = await fetch("/api/content", { cache: "no-store" });
            const json = await app().parseJsonSafe(res);
            if (res.ok && json.ok && isPlainObject(json.data)) {
                cmsData = deepMerge(defaults, json.data);
            } else {
                cmsData = defaults;
            }
        } catch {
            cmsData = defaults;
        }
        setDirty(false);
        renderAllCmsTabs();
    }

    async function saveCmsContent() {
        const btn = document.querySelector("#cmsSaveBtn");
        btn.disabled = true;
        try {
            const res = await fetch("/api/content", {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${app().getToken()}`
                },
                body: JSON.stringify({ data: cmsData })
            });
            const json = await app().parseJsonSafe(res);
            if (!res.ok || !json.ok) {
                throw new Error(json.error || "Không thể lưu cấu hình lên máy chủ.");
            }
            setDirty(false);
            app().showToast("Đã lưu thay đổi lên web chính!", "success");
        } catch (err) {
            app().showToast(err.message, "error");
        } finally {
            btn.disabled = false;
        }
    }

    window.AdminCMS = {
        async init() {
            if (!initialized) {
                initialized = true;
                bindGlobalCmsEvents();
            }
            await loadCmsContent();
        },
        refreshMedia: loadMediaGrid,
        reset() {
            cmsData = null;
            setDirty(false);
        }
    };
})();
