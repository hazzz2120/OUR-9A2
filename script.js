fetch("/api/visit", {
    method: "POST",
    headers: {
        "Content-Type": "application/json"
    },
    body: JSON.stringify({
        path: window.location.pathname
    })
}).catch(error => {
    console.error("Lỗi ghi nhận lượt truy cập:", error);
});

const $ = selector => document.querySelector(selector);

function isPlainObject(val) {
    return val !== null && typeof val === "object" && !Array.isArray(val);
}

function deepMerge(base, override) {
    if (!isPlainObject(base)) return override !== undefined ? override : base;
    const out = { ...base };
    if (!isPlainObject(override)) return out;
    for (const key of Object.keys(override)) {
        const bVal = base[key];
        const oVal = override[key];
        if (oVal === undefined || oVal === null) continue;
        if (isPlainObject(bVal) && isPlainObject(oVal)) {
            out[key] = deepMerge(bVal, oVal);
        } else {
            out[key] = oVal;
        }
    }
    return out;
}

function sanitizeUrl(url, fallback = "") {
    if (typeof url !== "string") return fallback;
    const trimmed = url.trim();
    if (!trimmed) return fallback;
    if (
        /^assets\/[a-zA-Z0-9._\-\/]+$/i.test(trimmed) ||
        /^\/api\/media\?[a-zA-Z0-9=&_%-]+$/i.test(trimmed) ||
        /^https?:\/\/[^\s<>"']+$/i.test(trimmed)
    ) {
        return trimmed;
    }
    return fallback;
}

function sanitizeHexColor(color) {
    if (typeof color !== "string") return "";
    const trimmed = color.trim();
    return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed) ? trimmed : "";
}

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
        let rawUrl = "";
        let type = defaultType;
        if (typeof entry === "string") {
            rawUrl = entry;
            type = defaultType === "video" ? "video" : inferMediaTypeFromUrl(entry);
        } else if (isPlainObject(entry)) {
            rawUrl = entry.url;
            type = entry.type === "video"
                ? "video"
                : (entry.type === "image" ? "image" : (defaultType === "video" ? "video" : inferMediaTypeFromUrl(entry.url)));
        }
        const safe = sanitizeUrl(rawUrl);
        if (!safe || seen.has(safe)) return;
        seen.add(safe);
        result.push({ url: safe, type });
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
    if (typeof item?.image === "string" && item.image) {
        pushEntry(item.image, "image");
    }

    return result;
}

async function loadSiteConfig() {
    const fallback = window.DEFAULT_SITE_CONFIG || {};
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
        const res = await fetch("/api/content", {
            signal: controller.signal,
            cache: "no-store"
        });
        if (!res.ok) return fallback;
        const json = await res.json();
        if (json && json.ok && isPlainObject(json.data)) {
            return deepMerge(fallback, json.data);
        }
    } catch (_) {
        // Fallback silently to DEFAULT_SITE_CONFIG
    } finally {
        clearTimeout(timer);
    }
    return fallback;
}

let CONFIG = window.DEFAULT_SITE_CONFIG || {};
let galleryItems = [];
let activeLightboxItems = [];
let currentImage = 0;
let currentMusic = -1;
let standaloneTeacherView = false;

const themeToggle = $("#themeToggle");
const mobileThemeToggle = $("#mobileThemeToggle");

function applyTheme(theme, persist = true) {
    const isDark = theme === "dark";
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
    if (themeToggle) {
        themeToggle.textContent = isDark ? "☀️" : "🌙";
        themeToggle.title = isDark ? "Chế độ sáng" : "Chế độ tối";
    }
    if (mobileThemeToggle) {
        mobileThemeToggle.textContent = isDark ? "☀️ Chế độ sáng" : "🌙 Chế độ tối";
    }
    if (persist) {
        try {
            localStorage.setItem("9a2_theme", isDark ? "dark" : "light");
        } catch (_) {}
    }
}

function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(current === "dark" ? "light" : "dark", true);
}

if (themeToggle) themeToggle.onclick = toggleTheme;
if (mobileThemeToggle) mobileThemeToggle.onclick = toggleTheme;

const mobileDrawer = $("#mobileDrawer");
const mobileMenuBtn = $("#mobileMenuBtn");
const closeMobileMenu = $("#closeMobileMenu");

function setMobileMenuOpen(open) {
    if (!mobileDrawer || !mobileMenuBtn) return;
    mobileDrawer.classList.toggle("hidden", !open);
    mobileDrawer.setAttribute("aria-hidden", String(!open));
    mobileMenuBtn.setAttribute("aria-expanded", String(open));
}

if (mobileMenuBtn) mobileMenuBtn.onclick = () => setMobileMenuOpen(true);
if (closeMobileMenu) closeMobileMenu.onclick = () => setMobileMenuOpen(false);
if (mobileDrawer) {
    const backdrop = mobileDrawer.querySelector(".mobile-drawer-backdrop");
    if (backdrop) backdrop.onclick = () => setMobileMenuOpen(false);
    mobileDrawer.querySelectorAll(".mobile-nav a").forEach(link => {
        link.onclick = () => setMobileMenuOpen(false);
    });
}

const teacherPopup = $("#teacherPopup");
const websiteIntro = $("#websiteIntro");

function showTeacherPopup(standalone = false) {
    standaloneTeacherView = standalone;
    const teacher = CONFIG.teacher || {};
    const tImg = $("#teacherImage");
    tImg.src = sanitizeUrl(teacher.image);
    tImg.decoding = "async";
    if ($("#teacherPopupSmall")) {
        $("#teacherPopupSmall").textContent = teacher.smallTitle || "Một lời cảm ơn đặc biệt";
    }
    $("#teacherName").textContent = teacher.name || "";
    $("#teacherRole").textContent = teacher.role || "";
    $("#teacherDescription").textContent = teacher.description || "";

    teacherPopup.classList.remove("hidden");
}

function showWebsiteIntro() {
    const intro = CONFIG.websiteIntro || {};
    if ($("#introSmallTitle")) {
        $("#introSmallTitle").textContent = intro.smallTitle || "CHÀO MỪNG ĐẾN VỚI 9A2";
    }
    $("#introTitle").textContent = intro.title || "";

    const introParts = $("#introParts");
    introParts.innerHTML = "";

    (intro.parts || []).forEach(part => {
        const element = document.createElement("div");
        element.className = "intro-part";

        const heading = document.createElement("h3");
        heading.textContent = part.title || "";
        element.appendChild(heading);

        const body = document.createElement("p");
        body.textContent = part.text || "";
        element.appendChild(body);

        const safeLink = sanitizeUrl(part.facebook);
        if (safeLink && /^https?:\/\//i.test(safeLink)) {
            const link = document.createElement("a");
            link.href = safeLink;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.className = "facebook-link";
            link.textContent = part.linkLabel || "Website của tôi";
            element.appendChild(link);
        }

        introParts.appendChild(element);
    });

    websiteIntro.classList.remove("hidden");
}

$("#continueTeacher").onclick = () => {
    teacherPopup.classList.add("hidden");
    if (standaloneTeacherView) {
        standaloneTeacherView = false;
        return;
    }
    setTimeout(() => {
        showWebsiteIntro();
    }, 300);
};

$("#startWebsite").onclick = () => {
    websiteIntro.classList.add("hidden");
};

const memberModal = $("#memberModal");

function openMember(index) {
    const member = (CONFIG.members || [])[index];
    if (!member) return;

    const modalImg = $("#modalMemberImage");
    modalImg.src = sanitizeUrl(member.image);
    modalImg.alt = member.name || "";

    $("#modalMemberName").textContent = member.name || "";
    $("#modalMemberRole").textContent = member.role || "";
    $("#modalMemberHobby").textContent = member.hobby || "";
    $("#modalMemberMessage").textContent = member.message || "";

    memberModal.classList.add("show");
}

document.querySelector(".modal-close").onclick = () => {
    memberModal.classList.remove("show");
};

memberModal.onclick = event => {
    if (event.target === memberModal) {
        memberModal.classList.remove("show");
    }
};

const imageModal = $("#imageModal");
const largeVideo = $("#largeVideo");
const previousImageBtn = $("#previousImage");
const nextImageBtn = $("#nextImage");
const saveImage = $("#saveImage");
const imageCounter = $("#imageCounter");
const imageCaption = $("#imageCaption");

function stopLightboxVideo() {
    if (!largeVideo) return;
    largeVideo.pause();
    largeVideo.removeAttribute("src");
    largeVideo.load();
    largeVideo.classList.add("hidden");
}

function closeLightbox() {
    stopLightboxVideo();
    imageModal.classList.remove("show");
}

function showImage() {
    if (!activeLightboxItems.length) return;

    stopLightboxVideo();

    const item = activeLightboxItems[currentImage];
    const largeImage = $("#largeImage");
    const isVideo = item.type === "video";

    const hideNav = activeLightboxItems.length <= 1;
    if (previousImageBtn) previousImageBtn.classList.toggle("hidden", hideNav);
    if (nextImageBtn) nextImageBtn.classList.toggle("hidden", hideNav);

    if (isVideo && largeVideo) {
        largeImage.classList.add("hidden");
        largeVideo.classList.remove("hidden");
        largeVideo.src = item.url;
        largeVideo.load();
        largeVideo.play().catch(() => {});

        const vidExtMatch = item.url.match(/\.(mp4|webm|ogg|ogv|mov|m4v)(?:$|[?#])/i);
        saveImage.textContent = "↓ Lưu video";
        saveImage.href = item.url;
        saveImage.download = `ky-niem-9a2-${currentImage + 1}${vidExtMatch ? "." + vidExtMatch[1] : ".mp4"}`;
    } else {
        largeImage.classList.remove("hidden");
        largeImage.src = item.url;
        largeImage.alt = item.caption || `Kỷ niệm 9A2 #${currentImage + 1}`;
        largeImage.decoding = "async";

        const extMatch = item.url.match(/\.(jpg|jpeg|png|webp|gif)(?:$|\?)/i);
        saveImage.textContent = "↓ Lưu ảnh";
        saveImage.href = item.url;
        saveImage.download = `ky-niem-9a2-${currentImage + 1}${extMatch ? "." + extMatch[1] : ".jpg"}`;
    }

    if (imageCounter) {
        imageCounter.textContent = `${currentImage + 1} / ${activeLightboxItems.length}`;
    }

    if (imageCaption) {
        if (item.caption) {
            imageCaption.textContent = item.caption;
            imageCaption.classList.remove("hidden");
        } else {
            imageCaption.textContent = "";
            imageCaption.classList.add("hidden");
        }
    }

    imageModal.classList.add("show");
}

$(".image-close").onclick = () => {
    closeLightbox();
};

$("#previousImage").onclick = event => {
    event.stopPropagation();
    if (!activeLightboxItems.length) return;
    currentImage = currentImage <= 0 ? activeLightboxItems.length - 1 : currentImage - 1;
    showImage();
};

$("#nextImage").onclick = event => {
    event.stopPropagation();
    if (!activeLightboxItems.length) return;
    currentImage = currentImage >= activeLightboxItems.length - 1 ? 0 : currentImage + 1;
    showImage();
};

imageModal.onclick = event => {
    if (event.target === imageModal) {
        closeLightbox();
    }
};

let touchStartX = 0;
let touchStartY = 0;
let touchOnVideo = false;

imageModal.addEventListener("touchstart", event => {
    touchOnVideo = Boolean(event.target && event.target.closest("video"));
    if (event.changedTouches.length) {
        touchStartX = event.changedTouches[0].clientX;
        touchStartY = event.changedTouches[0].clientY;
    }
}, { passive: true });

imageModal.addEventListener("touchend", event => {
    if (touchOnVideo || !imageModal.classList.contains("show") || !event.changedTouches.length) return;
    const dx = event.changedTouches[0].clientX - touchStartX;
    const dy = event.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) {
            $("#nextImage").click();
        } else {
            $("#previousImage").click();
        }
    }
}, { passive: true });

const galleryWrapper = $("#galleryWrapper");
const galleryMore = $("#galleryMore");

galleryMore.onclick = () => {
    const expanded = galleryWrapper.classList.toggle("expanded");
    if (expanded) {
        galleryWrapper.style.maxHeight = galleryWrapper.scrollHeight + "px";
        galleryMore.textContent = "Thu gọn ↑";
    } else {
        galleryWrapper.style.maxHeight = "";
        galleryMore.textContent = "Xem thêm ↓";
        galleryWrapper.scrollIntoView({ behavior: "smooth", block: "start" });
    }
};

const wishesWrapper = $("#wishesWrapper");
const wishesMore = $("#wishesMore");

wishesMore.onclick = () => {
    const expanded = wishesWrapper.classList.toggle("expanded");
    if (expanded) {
        wishesWrapper.style.maxHeight = wishesWrapper.scrollHeight + "px";
        wishesMore.textContent = "Thu gọn ↑";
    } else {
        wishesWrapper.style.maxHeight = "";
        wishesMore.textContent = "Xem thêm ↓";
        document.querySelector("#wishes").scrollIntoView({ behavior: "smooth", block: "start" });
    }
};

const audio = $("#audio");
const musicOverlay = $("#musicOverlay");
const musicList = $("#musicList");
const memoryVideo = $("#memoryVideo");
const musicButton = $("#musicButton");
const miniPlayer = $("#miniPlayer");
const miniCover = $("#miniCover");
const miniTitle = $("#miniTitle");
const miniSubtitle = $("#miniSubtitle");
const miniPlayPause = $("#miniPlayPause");

function createMusicList() {
    musicList.innerHTML = "";

    (CONFIG.music || []).forEach((music, index) => {
        const item = document.createElement("div");
        item.className = "music-item";

        const cover = document.createElement("img");
        cover.src = sanitizeUrl(music.cover);
        cover.alt = music.name || "";
        cover.loading = "lazy";
        cover.decoding = "async";
        item.appendChild(cover);

        const info = document.createElement("div");
        info.className = "music-item-info";

        const title = document.createElement("strong");
        title.textContent = music.name || "";
        info.appendChild(title);

        const sub = document.createElement("small");
        sub.textContent = `Bài ${index + 1}`;
        info.appendChild(sub);

        item.appendChild(info);

        const button = document.createElement("button");
        button.className = "music-play";
        button.textContent = "▶";
        item.appendChild(button);

        item.onclick = () => playMusic(index);

        button.onclick = event => {
            event.stopPropagation();
            if (index === currentMusic && !audio.paused) {
                audio.pause();
            } else {
                playMusic(index);
            }
        };

        musicList.appendChild(item);
    });
}

function playMusic(index) {
    const music = (CONFIG.music || [])[index];
    if (!music) return;
    const fileUrl = sanitizeUrl(music.file);
    if (!fileUrl) return;

    currentMusic = index;
    audio.src = fileUrl;
    audio.play().catch(() => {});
    updateMusicList();
}

function updateMusicList() {
    const items = document.querySelectorAll(".music-item");
    items.forEach((item, index) => {
        const button = item.querySelector(".music-play");
        if (index === currentMusic) {
            item.classList.add("playing");
            button.textContent = audio.paused ? "▶" : "❚❚";
        } else {
            item.classList.remove("playing");
            button.textContent = "▶";
        }
    });
}

function syncMusicUI() {
    const isPlaying = currentMusic >= 0 && !audio.paused;
    if (musicButton) {
        musicButton.classList.toggle("playing", isPlaying);
    }
    const music = (CONFIG.music || [])[currentMusic];
    if (miniPlayer && music) {
        miniCover.src = sanitizeUrl(music.cover);
        miniCover.alt = music.name || "";
        miniTitle.textContent = music.name || "";
        miniSubtitle.textContent = isPlaying ? "Đang phát" : "Đã tạm dừng";
        miniPlayPause.textContent = isPlaying ? "❚❚" : "▶";
        miniPlayer.classList.remove("hidden");
    }
    updateMusicList();
}

if (memoryVideo) {
    memoryVideo.addEventListener("play", () => {
        if (!audio.paused) audio.pause();
        if (largeVideo && !largeVideo.paused) largeVideo.pause();
    });
}

if (largeVideo) {
    largeVideo.addEventListener("play", () => {
        if (!audio.paused) audio.pause();
        if (memoryVideo && !memoryVideo.paused) memoryVideo.pause();
    });
}

audio.onplay = () => {
    if (memoryVideo && !memoryVideo.paused) memoryVideo.pause();
    if (largeVideo && !largeVideo.paused) largeVideo.pause();
    syncMusicUI();
};

audio.onpause = () => {
    syncMusicUI();
};

if ($("#miniPrev")) {
    $("#miniPrev").onclick = () => {
        const list = CONFIG.music || [];
        if (!list.length) return;
        const prev = currentMusic <= 0 ? list.length - 1 : currentMusic - 1;
        playMusic(prev);
    };
}

if ($("#miniNext")) {
    $("#miniNext").onclick = () => {
        const list = CONFIG.music || [];
        if (!list.length) return;
        const next = currentMusic >= list.length - 1 ? 0 : currentMusic + 1;
        playMusic(next);
    };
}

if (miniPlayPause) {
    miniPlayPause.onclick = () => {
        if (currentMusic < 0) return;
        if (audio.paused) {
            audio.play().catch(() => {});
        } else {
            audio.pause();
        }
    };
}

if ($("#miniOpen")) {
    $("#miniOpen").onclick = () => {
        if (musicButton) musicButton.click();
    };
}

if ($("#miniStop")) {
    $("#miniStop").onclick = () => {
        audio.pause();
        audio.currentTime = 0;
        if (miniPlayer) miniPlayer.classList.add("hidden");
        if (musicButton) musicButton.classList.remove("playing");
        updateMusicList();
    };
}

if (musicButton) {
    musicButton.onclick = () => {
        if (!musicList.children.length) createMusicList();
        musicOverlay.classList.add("show");
        updateMusicList();
    };
}

$("#closeMusic").onclick = () => {
    musicOverlay.classList.remove("show");
};

musicOverlay.onclick = event => {
    if (event.target === musicOverlay) {
        musicOverlay.classList.remove("show");
    }
};

audio.onended = () => {
    const list = CONFIG.music || [];
    if (!list.length) return;
    currentMusic = currentMusic + 1 >= list.length ? 0 : currentMusic + 1;
    playMusic(currentMusic);
};

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        musicOverlay.classList.remove("show");
        memberModal.classList.remove("show");
        closeLightbox();
        setMobileMenuOpen(false);
    } else if (imageModal.classList.contains("show")) {
        if (event.key === "ArrowLeft") {
            $("#previousImage").click();
        } else if (event.key === "ArrowRight") {
            $("#nextImage").click();
        }
    }
});

const isPlaceholderText = text => {
    const normalized = String(text || "").trim().toLowerCase();
    return normalized === "wait me for upd" ||
        normalized === "chờ cập nhật thêm:))" ||
        normalized === "chờ cập nhật thêm";
};

function renderSite() {
    document.title = (CONFIG.className || "Thanh Xuân 9A2") + " - Lưu Bút";

    if ($("#logoLink")) $("#logoLink").textContent = CONFIG.logoText || "Thanh Xuân";
    if ($("#mobileDrawerTitle")) $("#mobileDrawerTitle").textContent = CONFIG.className || "Thanh Xuân 9A2";
    if ($("#heroSubtitle")) $("#heroSubtitle").textContent = CONFIG.heroSubtitle || "";
    $("#classTitle").textContent = CONFIG.className || "";
    $("#classDescription").textContent = CONFIG.description || "";
    if ($("#heroBtn1")) $("#heroBtn1").textContent = CONFIG.heroBtn1Text || "Xem thành viên";
    if ($("#heroBtn2")) $("#heroBtn2").textContent = CONFIG.heroBtn2Text || "Xem kỷ niệm";
    if ($("#footerTitle")) $("#footerTitle").textContent = CONFIG.footerTitle || "Thanh Xuân";
    if ($("#footerQuote")) $("#footerQuote").textContent = CONFIG.footerQuote || "";
    if ($("#footerSymbol")) $("#footerSymbol").textContent = CONFIG.footerSymbol || "♥";

    const heroBg = $("#heroBg");
    const heroBgUrl = sanitizeUrl(CONFIG.heroBackground);
    if (heroBg && heroBgUrl) {
        heroBg.style.backgroundImage = `url("${heroBgUrl}")`;
        heroBg.classList.add("has-image");
    }

    const appearance = CONFIG.appearance || {};
    const accent = sanitizeHexColor(appearance.accentColor);
    if (accent) {
        document.documentElement.style.setProperty("--accent", accent);
    }

    let savedTheme = null;
    try {
        savedTheme = localStorage.getItem("9a2_theme");
    } catch (_) {}
    applyTheme(savedTheme || (appearance.defaultTheme === "dark" ? "dark" : "light"), false);

    const announcement = CONFIG.announcement || {};
    const banner = $("#announcementBanner");
    if (banner) {
        if (announcement.enabled && announcement.text && announcement.text.trim()) {
            banner.textContent = announcement.text.trim();
            banner.classList.remove("hidden");
        } else {
            banner.classList.add("hidden");
        }
    }

    const maintenance = CONFIG.maintenance || {};
    const maintOverlay = $("#maintenanceOverlay");
    if (maintOverlay) {
        if (maintenance.enabled) {
            if ($("#maintenanceTitle")) $("#maintenanceTitle").textContent = maintenance.title || "Trang web đang bảo trì";
            if ($("#maintenanceMessage")) $("#maintenanceMessage").textContent = maintenance.message || "";
            maintOverlay.classList.remove("hidden");
        } else {
            maintOverlay.classList.add("hidden");
        }
    }

    const sections = CONFIG.sections || {};
    const sectionMap = [
        ["members", "#membersSubtitle", "#membersTitle"],
        ["gallery", "#gallerySubtitle", "#galleryTitle"],
        ["timeline", "#timelineSubtitle", "#timelineTitle"],
        ["video", "#videoSubtitle", "#videoTitle"],
        ["wishes", "#wishesSubtitle", "#wishesTitle"],
        ["music", "#musicSubtitle", "#musicHeading"]
    ];
    sectionMap.forEach(([key, subSel, titleSel]) => {
        const sec = sections[key];
        if (!sec) return;
        if ($(subSel)) $(subSel).textContent = sec.subtitle || "";
        if ($(titleSel)) $(titleSel).textContent = sec.title || "";
    });

    const visibility = CONFIG.visibility || {};
    ["members", "gallery", "timeline", "video", "wishes"].forEach(key => {
        const visible = visibility[key] !== false;
        const secEl = document.getElementById(key);
        if (secEl) secEl.classList.toggle("hidden", !visible);
        document.querySelectorAll(`header nav a[href="#${key}"], .mobile-nav a[href="#${key}"]`).forEach(link => {
            link.classList.toggle("hidden", !visible);
        });
    });
    if (musicButton) {
        musicButton.classList.toggle("hidden", visibility.music === false);
    }

    const videoCfg = CONFIG.video || {};
    if (memoryVideo) {
        const posterUrl = sanitizeUrl(videoCfg.poster);
        if (posterUrl) memoryVideo.poster = posterUrl;
        const srcUrl = sanitizeUrl(videoCfg.src);
        const sourceEl = memoryVideo.querySelector("source");
        if (sourceEl && srcUrl) {
            sourceEl.src = srcUrl;
            memoryVideo.load();
        }
    }

    const teacherTribute = $("#teacherTribute");
    if (teacherTribute) {
        teacherTribute.innerHTML = "";
        const teacher = CONFIG.teacher || {};
        const tCard = document.createElement("div");
        tCard.className = "teacher-tribute-card";

        const tImg = document.createElement("img");
        tImg.src = sanitizeUrl(teacher.image);
        tImg.alt = teacher.name || "";
        tImg.loading = "lazy";
        tImg.decoding = "async";
        tCard.appendChild(tImg);

        const tInfo = document.createElement("div");
        tInfo.className = "teacher-tribute-info";

        const tBadge = document.createElement("span");
        tBadge.className = "status-badge";
        tBadge.textContent = teacher.badge || "Tri ân GVCN 9A2";
        tInfo.appendChild(tBadge);

        const tName = document.createElement("h3");
        tName.textContent = teacher.name || "";
        tInfo.appendChild(tName);

        const tRole = document.createElement("p");
        tRole.className = "teacher-tribute-role";
        tRole.textContent = teacher.role || "";
        tInfo.appendChild(tRole);

        const tDesc = document.createElement("p");
        tDesc.className = "teacher-tribute-desc";
        tDesc.textContent = teacher.description || "";
        tInfo.appendChild(tDesc);

        const tBtn = document.createElement("button");
        tBtn.type = "button";
        tBtn.className = "teacher-tribute-btn";
        tBtn.textContent = "Xem lại lời tri ân";
        tBtn.onclick = () => showTeacherPopup(true);
        tInfo.appendChild(tBtn);

        tCard.appendChild(tInfo);
        teacherTribute.appendChild(tCard);
    }

    const membersContainer = $("#membersContainer");
    membersContainer.innerHTML = "";
    (CONFIG.members || []).forEach((member, index) => {
        const card = document.createElement("div");
        card.className = "member-card";

        const img = document.createElement("img");
        img.src = sanitizeUrl(member.image);
        img.alt = member.name || "";
        img.loading = "lazy";
        img.decoding = "async";
        card.appendChild(img);

        const nameEl = document.createElement("h3");
        nameEl.textContent = member.name || "";
        card.appendChild(nameEl);

        const roleEl = document.createElement("p");
        roleEl.textContent = member.role || "";
        if (member.photoStatus) {
            const badge = document.createElement("span");
            badge.className = "status-badge";
            badge.textContent = member.photoStatus;
            roleEl.appendChild(document.createElement("br"));
            roleEl.appendChild(badge);
        }
        card.appendChild(roleEl);

        card.onclick = () => openMember(index);
        membersContainer.appendChild(card);
    });

    const galleryContainer = $("#galleryContainer");
    galleryContainer.innerHTML = "";
    galleryItems = (CONFIG.gallery || [])
        .map(entry => {
            if (typeof entry === "string") {
                const url = sanitizeUrl(entry);
                return url ? { url, caption: "" } : null;
            }
            if (isPlainObject(entry)) {
                const url = sanitizeUrl(entry.url);
                return url ? { url, caption: String(entry.caption || "") } : null;
            }
            return null;
        })
        .filter(Boolean);

    galleryItems.forEach((entry, index) => {
        const item = document.createElement("div");
        item.className = "gallery-item";

        const img = document.createElement("img");
        img.src = entry.url;
        img.alt = entry.caption || `Kỷ niệm 9A2 #${index + 1}`;
        img.loading = "lazy";
        img.decoding = "async";
        item.appendChild(img);

        item.onclick = () => {
            activeLightboxItems = galleryItems;
            currentImage = index;
            showImage();
        };
        galleryContainer.appendChild(item);
    });

    const timelineContainer = $("#timelineContainer");
    timelineContainer.innerHTML = "";
    (CONFIG.timeline || []).forEach(item => {
        const element = document.createElement("div");
        element.className = "timeline-item";

        const dot = document.createElement("div");
        dot.className = "timeline-dot";
        element.appendChild(dot);

        const content = document.createElement("div");
        content.className = "timeline-content";

        const dateEl = document.createElement("small");
        dateEl.textContent = item.date || "";
        content.appendChild(dateEl);

        const titleEl = document.createElement("h3");
        titleEl.textContent = isPlaceholderText(item.title) ? "Sự kiện sắp tới" : (item.title || "");
        content.appendChild(titleEl);

        if (isPlaceholderText(item.text)) {
            const badge = document.createElement("span");
            badge.className = "status-badge";
            badge.textContent = "Đang cập nhật";
            content.appendChild(badge);
        } else {
            const textEl = document.createElement("p");
            textEl.textContent = item.text || "";
            content.appendChild(textEl);
        }

        const tlMedia = normalizeTimelineMedia(item);

        if (tlMedia.length) {
            const imgGrid = document.createElement("div");
            imgGrid.className = tlMedia.length === 1 ? "timeline-images single" : "timeline-images";
            const captionText = [item.title, item.date].filter(Boolean).join(" — ");

            tlMedia.forEach((mediaEntry, mediaIdx) => {
                const wrap = document.createElement("div");
                wrap.className = mediaEntry.type === "video"
                    ? "timeline-image-wrap is-video"
                    : "timeline-image-wrap";

                if (mediaEntry.type === "video") {
                    const videoEl = document.createElement("video");
                    videoEl.muted = true;
                    videoEl.playsInline = true;
                    videoEl.preload = "metadata";
                    videoEl.src = mediaEntry.url.includes("#") ? mediaEntry.url : `${mediaEntry.url}#t=0.1`;
                    wrap.appendChild(videoEl);

                    const badge = document.createElement("span");
                    badge.className = "timeline-video-badge";
                    badge.textContent = "🎬 Video";
                    wrap.appendChild(badge);

                    const playBtn = document.createElement("span");
                    playBtn.className = "timeline-video-play";
                    playBtn.textContent = "▶";
                    playBtn.setAttribute("aria-hidden", "true");
                    wrap.appendChild(playBtn);
                } else {
                    const imgEl = document.createElement("img");
                    imgEl.src = mediaEntry.url;
                    imgEl.alt = captionText || "Ảnh kỷ niệm";
                    imgEl.loading = "lazy";
                    imgEl.decoding = "async";
                    wrap.appendChild(imgEl);
                }

                wrap.onclick = () => {
                    activeLightboxItems = tlMedia.map(m => ({
                        url: m.url,
                        type: m.type,
                        caption: captionText
                    }));
                    currentImage = mediaIdx;
                    showImage();
                };

                imgGrid.appendChild(wrap);
            });

            content.appendChild(imgGrid);
        }

        element.appendChild(content);
        timelineContainer.appendChild(element);
    });

    const wishesContainer = $("#wishesContainer");
    wishesContainer.innerHTML = "";
    (CONFIG.wishes || []).forEach(wish => {
        const rawText = String(wish.text || "").trim();
        if (!rawText) return;

        const element = document.createElement("div");
        element.className = "wish";

        if (isPlaceholderText(rawText)) {
            const badge = document.createElement("span");
            badge.className = "status-badge";
            badge.textContent = "Đang cập nhật";
            element.appendChild(badge);
        } else {
            const textEl = document.createElement("p");
            textEl.className = "wish-text";
            textEl.textContent = rawText;
            element.appendChild(textEl);

            if (rawText.length > 160) {
                textEl.classList.add("clamped");
                const toggleBtn = document.createElement("button");
                toggleBtn.type = "button";
                toggleBtn.className = "wish-toggle";
                toggleBtn.textContent = "Đọc thêm";
                toggleBtn.onclick = () => {
                    const clamped = textEl.classList.toggle("clamped");
                    toggleBtn.textContent = clamped ? "Đọc thêm" : "Thu gọn";
                    if (wishesWrapper.classList.contains("expanded")) {
                        wishesWrapper.style.maxHeight = wishesWrapper.scrollHeight + "px";
                    }
                };
                element.appendChild(toggleBtn);
            }
        }

        const nameEl = document.createElement("strong");
        nameEl.textContent = `— ${wish.name || ""}`;
        element.appendChild(nameEl);

        wishesContainer.appendChild(element);
    });

    createMusicList();

    if (appearance.showPopups === false || maintenance.enabled) {
        teacherPopup.classList.add("hidden");
        websiteIntro.classList.add("hidden");
    } else {
        showTeacherPopup(false);
    }

    const revealSections = document.querySelectorAll(".section");
    if ("IntersectionObserver" in window) {
        revealSections.forEach(sec => sec.classList.add("reveal-section"));
        const revealObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("revealed");
                    observer.unobserve(entry.target);
                }
            });
        }, { threshold: 0.08 });
        revealSections.forEach(sec => revealObserver.observe(sec));
    }
}

(async function initSite() {
    CONFIG = await loadSiteConfig();
    renderSite();
})();
