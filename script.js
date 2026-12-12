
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

const CONFIG = {

 
    className: "Thanh Xuân của 9A2",

    description:
        "Nơi lưu giữ những ngày tháng đẹp nhất của 9A2.",


  teacher: {

    name: "Cô Đỗ Thị Oanh",

    role: "Giáo viên chủ nhiệm lớp 9A2 trong 4 năm qua",

    image:
        "assets/anh/437a6c31-99da-4ab5-8c45-a48ca37ff258.jpg",

    description:
        "Cô là người đã đồng hành cùng chúng em trong những năm tháng đáng nhớ. Cảm ơn cô vì những bài học, sự quan tâm và những kỷ niệm đẹp mà cô đã dành cho tập thể 9A2."

},


websiteIntro: {

    title:
        "Thanh Xuân của 9A2",

    parts: [

        {
            title:
                "01 — Giới thiệu trang web",

            text:
                "Đây là trang web của 9A2 khóa 2026-2027 trường thcs Quỳnh Lưu."
        },


        {
            title:
                "02 — Mục đích lập web",

            text:
                "Web được phát triển với mục đích lưu giữ những kỷ niệm, những khoảng khắc đáng nhớ và đẹp nhất mà các thành viên của lớp 9A2 đã từng trải qua cùng nhau"
        },


        {
            title:
                "03 — Một lời nhắn",

            text:
                "Mong rằng khi quay lại nơi này, chúng ta vẫn có thể nhớ về những ngày tháng đã từng cùng nhau cười, cùng nhau học tập và cùng nhau trưởng thành."
        },

        {
            title:
                "04 - Người phát triển web",

            text:
                "web được phát triển bởi Đinh Việt Anh, 1 thành viên của 9A2. ",


            facebook: "https://my-web-258.pages.dev/"

        },

    ]

},



    


    /* THÀNH VIÊN */

    members: [

        {
            name: "Quách Phương Vy",
            role: "Lớp trưởng ( chưa xin phép đăng ảnh nên kco ảnh)",

            image:
                "assets/anh/avtv.jpg",

            hobby:
                "học",

            message:
                "nào hỏi sau."
        },


        {
            name: "Nguyễn Tuyết Nhung",
            role: "Lớp phó trật tự:)",

            image:
                "assets/anh/da51eb87-5aca-4d48-ba65-1a7a6ba64cc5.jpg",

            hobby:
                "cầu lông",

            message:
                "đời bố, bố quản."
        },


        {
            name: "Nguyễn Phương Ly",
            role: "Sao đỏ",

            image:
                "assets/anh/1788450220131_24401418719614009_24401418719614009_134e330905734455ceea5db2f28bec85.jpg",

            hobby:
                "Ca hát, múa máy và TIỀN",

            message:
                "Tương lai phú bà."
        },


        {
            name: "Đinh Hoàng Ngọc Hà",
            role: "lớp phó kiêm học bá ",

            image:
                "assets/anh/first.jpg",

            hobby:
                "kbt nữa",

            message:
                "trùm tư duy và ghi nhớ."
        },

        {
            name: "Nguyễn Trà My",
            role: "sao đỏ",

            image:
                "assets/anh/my.jpg",

            hobby:
                "lướt tiktok",

            message:
                "tương lai tỉ phú."
        },

        {
            name: "Nguyễn Phúc Khánh Nam",
            role: "Thành viên lớp",

            image: "assets/anh/images.jpg",

            hobby: "đạp xe",
            message: "mê xe hơn mê gái",
        }

    ],


    

    gallery: [

        "assets/anh/lop7td.jpg",

        "assets/anh/mualop8.jpg",

        "assets/anh/snhatbanh.jpg",

        "assets/anh/xetang.jpg",

        "assets/anh/anhl8.jpg",

        "assets/anh/ditn.jpg",

        "assets/anh/idk.jpg",

        "assets/anh/muacg.jpg",

        "assets/anh/kg9.jpg",

        "",
        "",


    ],



    timeline: [

        {
            date: "Ngày 5, Tháng 9, năm 2026",

            title: "khai giảng năm học mới 2026-2027",

            text:
                "Vậy là ngày 5/9, khai giảng năm lớp lớp 9 đã đến nhẹ nhàng nhưng đầy bâng khuâng — tiếng trống khai trường vang lên cũng là lúc đếm ngược từng ngày chia xa mái trường Trung học cơ sở.Bốn năm cấp 2, gói trọn cả một thời ngây thơ, hồn nhiên và đẹp đẽ nhất của tuổi trẻ."
        },


        {
            date: "Tháng 2, 2026",

            title: "Tết Nguyên Đán",

            text:
                "Cùng nhau trang trí cho lớp."
        },


        {
            date: "Ngày 8, Tháng 3, 2026",

            title: "Ngày 8/3",

            text:
                "Những món quà nhỏ của con trai trong lớp dành cho các bạn nữ, tuy là món quà không to và còn tặng muộn:) nhưng chứa đựng nhiều tình cảm dành cho các bạn nữ. "
        },


        {
            date: "Tháng 5, 2025",

            title: "wait me for upd",

            text:
                "wait me for upd"
        },


        {
            date: "Tháng 6, ",

            title: "wait me for upd",

            text:
                "wait me for upd"
        }

    ],



    wishes: [

        {
            name: "Quách Phương Vy",

            text:
                "chờ cập nhật thêm:))"
        },


        {
            name: "Đinh Hoàng Ngọc Hà",

            text:
                "chờ cập nhật thêm:))"
        },


        {
            name: "Đinh Việt Anh",

            text:
                "chờ cập nhật thêm:))"
        },


        {
            name: "Nguyễn Tuyết Nhung",

            text:
                "Bố chúc tất cả mọi người đỗ c3"
        },


        {
            name: "Nguyễn Minh Hiếu",

            text:
                "chờ cập nhật thêm:))"
        },


        {
            name: "Phạm Bảo Trâm",

            text:
                "chờ cập nhật thêm:))"
        },


        {
            name: "Nguyễn Trà My",

            text:
                "Hallo!!! Chào các bạn nha mình là Nguyễn Trà My thành viên của lớp 9A2. Mình muốn gửi lời cảm ơn và xin lỗi đến các bạn lớp 9A2. Cảm ơn vì đã là 1 phần trong thanh xuân rực rỡ của tớ💗trao cho tớ niềm vui,nỗi buồn,và hạnh phúc.Xin lỗi vì các cậu đã phải chịu đựng cái tính của tớ,nhiều lúc cũng k hiểu sao tớ lại lm như vậy nx. Tớ mong sau này dù mn có buồn hay vui mà k có người trò chuyện thì cứ nhắn tin hoặc gọi điện cho tớ,bởi vì tớ luôn ở đây và lắng nghe các cậu💗 Mong rằng lớp mình sẽ đỗ NV1 hết💝"
        },


        {
            name: "Tập thể lớp",

            text:
                "chờ cập nhật thêm:))"
        },

        {
            name: "Đào Quốc Cường",

            text: 
                "chờ cập nhật thêm"
        },

        {
            name: "Phạm Ngọc Hân",

            text: 
                "chờ cập nhật thêm"
        },

        {
            name: "Nguyễn Phương Ly",

            text: 
                "chờ cập nhật thêm"
        },

        {
            name: "Nguyễn Kiều Trang",

            text: 
                "chờ cập nhật thêm"
        },

        {
            name: "Đinh Bảo Long",

            text: 
                "chờ cập nhật thêm"
        },

        {
            name: "Nguyễn Phúc Khánh Nam",

            text: 
                ""
        },

        {
            name: "Hoàng Hải Băng",

            text: 
                "chờ cập nhật thêm"
        },

        {
            name: "Hoàng Vũ Thành Đạt",

            text: 
                "chờ cập nhật thêm"
        },

    ],

    



    music: [

        {
            name: "Phép màu",

            file:
                "assets/music/pm.mp3",

            cover:
                "assets/anh/Ảnh chụp màn hình 2026-09-03 214824.png"
        },

        {
            name: "Mình cùng nhau đóng băng",

            file:
                "assets/music/db.mp3",

            cover:
                "assets/anh/mcndb.png"
        },

        {
            name: "Năm tháng ấy",

            file:
                "assets/music/nta.mp3",

            cover:
                "assets/anh/nta.png"
        },

        {
            name: "Có hẹn với thanh xuân",

            file:
                "assets/music/cohenvoithanhxuan.mp3",

            cover:
                "assets/anh/avt.png"
        },

    ]

};



const $ = selector =>
    document.querySelector(selector);



document.title =
    CONFIG.className + " - Lưu Bút";

$("#classTitle").textContent =
    CONFIG.className;

$("#classDescription").textContent =
    CONFIG.description;


const teacherPopup = $("#teacherPopup");
const websiteIntro = $("#websiteIntro");

function showTeacherPopup() {

    $("#teacherImage").src = CONFIG.teacher.image;
    $("#teacherName").textContent = CONFIG.teacher.name;
    $("#teacherRole").textContent = CONFIG.teacher.role;
    $("#teacherDescription").textContent = CONFIG.teacher.description;

    teacherPopup.classList.remove("hidden");
}

function showWebsiteIntro() {

    $("#introTitle").textContent =
        CONFIG.websiteIntro.title;

    const introParts = $("#introParts");

    introParts.innerHTML = "";

    CONFIG.websiteIntro.parts.forEach(part => {

        const element = document.createElement("div");

        element.className = "intro-part";

        const heading = document.createElement("h3");
        heading.textContent = part.title || "";
        element.appendChild(heading);

        const body = document.createElement("p");
        body.textContent = part.text || "";
        element.appendChild(body);

        if (part.facebook && /^https?:\/\//i.test(part.facebook)) {
            const link = document.createElement("a");
            link.href = part.facebook;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.className = "facebook-link";
            link.textContent = "Website của tôi";
            element.appendChild(link);
        }

        introParts.appendChild(element);

    });

    websiteIntro.classList.remove("hidden");
}


showTeacherPopup();


$("#continueTeacher").onclick = () => {

    teacherPopup.classList.add("hidden");

    setTimeout(() => {

        showWebsiteIntro();

    }, 300);

};


$("#startWebsite").onclick = () => {

    websiteIntro.classList.add("hidden");

};


const membersContainer =
    $("#membersContainer");


CONFIG.members.forEach((member, index) => {

    const card =
        document.createElement("div");

    card.className =
        "member-card";

    const img = document.createElement("img");
    img.src = member.image;
    img.alt = member.name || "";
    img.loading = "lazy";
    card.appendChild(img);

    const nameEl = document.createElement("h3");
    nameEl.textContent = member.name || "";
    card.appendChild(nameEl);

    const roleEl = document.createElement("p");
    roleEl.textContent = member.role || "";
    card.appendChild(roleEl);

    card.onclick = () =>
        openMember(index);

    membersContainer.appendChild(card);

});


const memberModal =
    $("#memberModal");


function openMember(index) {

    const member =
        CONFIG.members[index];

    if (!member) return;

    const modalImg = $("#modalMemberImage");
    modalImg.src = member.image;
    modalImg.alt = member.name || "";

    $("#modalMemberName").textContent =
        member.name;

    $("#modalMemberRole").textContent =
        member.role;

    $("#modalMemberHobby").textContent =
        member.hobby;

    $("#modalMemberMessage").textContent =
        member.message;

    memberModal.classList.add("show");

}


document.querySelector(".modal-close")
    .onclick = () => {

        memberModal.classList.remove("show");

    };


memberModal.onclick = event => {

    if (event.target === memberModal) {

        memberModal.classList.remove("show");

    }

};


const galleryContainer =
    $("#galleryContainer");

let currentImage = 0;


const galleryImages = CONFIG.gallery.filter(Boolean);

galleryImages.forEach((image, index) => {

    const item =
        document.createElement("div");

    item.className =
        "gallery-item";

    const img = document.createElement("img");
    img.src = image;
    img.alt = `Kỷ niệm 9A2 #${index + 1}`;
    img.loading = "lazy";
    item.appendChild(img);

    item.onclick = () => {

        currentImage = index;

        showImage();

    };

    galleryContainer.appendChild(item);

});


const imageModal =
    $("#imageModal");


const saveImage = $("#saveImage");

function showImage() {

    if (!galleryImages.length) return;

    const image = galleryImages[currentImage];
    const largeImage = $("#largeImage");

    largeImage.src = image;
    largeImage.alt = `Kỷ niệm 9A2 #${currentImage + 1}`;

    const extMatch = image.match(/\.[a-z0-9]+$/i);
    saveImage.href = image;
    saveImage.download = `ky-niem-9a2-${currentImage + 1}${extMatch ? extMatch[0] : ".jpg"}`;

    imageModal.classList.add("show");

}


$(".image-close").onclick = () => {

    imageModal.classList.remove("show");

};


$("#previousImage").onclick = event => {

    event.stopPropagation();

    if (!galleryImages.length) return;

    currentImage--;

    if (currentImage < 0)
    currentImage =
        galleryImages.length - 1;

    showImage();

};


$("#nextImage").onclick = event => {

    event.stopPropagation();

    if (!galleryImages.length) return;

    currentImage++;

    if (
        currentImage >=
        galleryImages.length
    )
    currentImage = 0;

    showImage();

};


imageModal.onclick = event => {

    if (event.target === imageModal) {

        imageModal.classList.remove("show");

    }

};


const timelineContainer =
    $("#timelineContainer");


CONFIG.timeline.forEach(item => {

    const element =
        document.createElement("div");

    element.className =
        "timeline-item";

    const dot = document.createElement("div");
    dot.className = "timeline-dot";
    element.appendChild(dot);

    const content = document.createElement("div");
    content.className = "timeline-content";

    const dateEl = document.createElement("small");
    dateEl.textContent = item.date || "";
    content.appendChild(dateEl);

    const titleEl = document.createElement("h3");
    titleEl.textContent = item.title || "";
    content.appendChild(titleEl);

    const textEl = document.createElement("p");
    textEl.textContent = item.text || "";
    content.appendChild(textEl);

    element.appendChild(content);

    timelineContainer.appendChild(element);

});




const wishesContainer =
    $("#wishesContainer");


CONFIG.wishes.forEach(wish => {

    const element =
        document.createElement("div");

    element.className =
        "wish";

    const textEl = document.createElement("p");
    textEl.textContent = wish.text || "";
    element.appendChild(textEl);

    const nameEl = document.createElement("strong");
    nameEl.textContent = `— ${wish.name || ""}`;
    element.appendChild(nameEl);

    wishesContainer.appendChild(element);

});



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

        galleryWrapper.scrollIntoView({
            behavior: "smooth",
            block: "start"
        });
    }
};




const wishesWrapper = $("#wishesWrapper");
const wishesMore = $("#wishesMore");

wishesMore.onclick = () => {

    const expanded =
        wishesWrapper.classList.toggle("expanded");

    if (expanded) {

        wishesWrapper.style.maxHeight = wishesWrapper.scrollHeight + "px";
        wishesMore.textContent =
            "Thu gọn ↑";

    } else {

        wishesWrapper.style.maxHeight = "";
        wishesMore.textContent =
            "Xem thêm ↓";

        document.querySelector("#wishes")
            .scrollIntoView({
                behavior: "smooth",
                block: "start"
            });

    }

};




const audio =
    $("#audio");

const musicOverlay =
    $("#musicOverlay");

const musicList =
    $("#musicList");

let currentMusic = -1;


function createMusicList() {

    musicList.innerHTML = "";

    CONFIG.music.forEach((music, index) => {

        const item =
            document.createElement("div");

        item.className =
            "music-item";

        const cover = document.createElement("img");
        cover.src = music.cover;
        cover.alt = music.name || "";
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


        /* BẤM VÀO CẢ BÀI */

        item.onclick = () => {

            playMusic(index);

        };


        /* BẤM VÀO NÚT ▶ / ❚❚ */

        button.onclick = (event) => {

            event.stopPropagation();

            if (
                index === currentMusic &&
                !audio.paused
            ) {

                audio.pause();

            } else {

                playMusic(index);

            }

        };


        musicList.appendChild(item);

    });

}


function playMusic(index) {

    const music =
        CONFIG.music[index];

    if (!music) return;

    currentMusic = index;

    audio.src =
        music.file;

    audio.play()
        .catch(() => {});

    updateMusicList();

}


function updateMusicList() {

    const items =
        document.querySelectorAll(
            ".music-item"
        );

    items.forEach((item, index) => {

        const button =
            item.querySelector(
                ".music-play"
            );

        if (index === currentMusic) {

            item.classList.add(
                "playing"
            );

            button.textContent =
                audio.paused
                ? "▶"
                : "❚❚";

        } else {

            item.classList.remove(
                "playing"
            );

            button.textContent =
                "▶";

        }

    });

}

const memoryVideo = $("#memoryVideo");

if (memoryVideo) {
    memoryVideo.addEventListener("play", () => {
        if (!audio.paused) {
            audio.pause();
        }
    });
}

audio.onplay = () => {

    if (memoryVideo && !memoryVideo.paused) {
        memoryVideo.pause();
    }

    updateMusicList();

};

audio.onpause = () => {

    updateMusicList();

};



$("#musicButton").onclick = () => {

    if (!musicList.children.length) {
        createMusicList();
    }

    musicOverlay.classList.add(
        "show"
    );

    updateMusicList();

};


/* ĐÓNG CỬA SỔ */

$("#closeMusic").onclick = () => {

    musicOverlay.classList.remove(
        "show"
    );

};




/* BẤM RA NGOÀI CỬA SỔ */

musicOverlay.onclick = (event) => {

    if (
        event.target ===
        musicOverlay
    ) {

        musicOverlay.classList.remove(
            "show"
        );

    }

};





/* HẾT BÀI → TỰ CHUYỂN BÀI */

audio.onended = () => {

    if (!CONFIG.music.length) return;

    currentMusic++;

    if (
        currentMusic >=
        CONFIG.music.length
    ) {

        currentMusic = 0;

    }

    playMusic(currentMusic);

};




document.addEventListener(
    "keydown",
    (event) => {

        if (event.key === "Escape") {

            musicOverlay.classList.remove("show");
            memberModal.classList.remove("show");
            imageModal.classList.remove("show");

        } else if (imageModal.classList.contains("show")) {

            if (event.key === "ArrowLeft") {
                $("#previousImage").click();
            } else if (event.key === "ArrowRight") {
                $("#nextImage").click();
            }

        }

    }
);

