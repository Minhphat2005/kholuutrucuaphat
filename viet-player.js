window.setupMusic = function (request) {
  const $ = (id) => document.getElementById(id),
    audio = $("player"),
    panel = $("library"),
    api = "https://api.openverse.org/v1/audio/",
    db = "/rest/v1/pk_tracks",
    note = (t) => ($("musicStatus").textContent = t);
  let user,
    results = [],
    saved = [],
    playing = null,
    order = [],
    mode = "search",
    generation = 0,
    attempt = 0,
    loadId = 0;
  function track(x) {
    if (
      x.license !== "cc0" ||
      x.source !== "freesound" ||
      !/^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/.test(
        x.license_url,
      ) ||
      !/^https:\/\/cdn\.freesound\.org\/previews\/\d+\/[\w-]+\.mp3$/.test(
        x.url,
      ) ||
      !x.id ||
      !x.duration ||
      x.mature
    )
      return null;
    return {
      id: x.id,
      title: (x.title || "Không tên").slice(0, 300),
      artist: (x.creator || "Freesound").slice(0, 200),
      duration: Math.round(x.duration),
      url: x.url,
    };
  }
  async function lookup(path) {
    const response = await fetch(api + path, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw Error(response.status === 429 ? "limit" : "api");
    return response.json();
  }
  function mini() {
    $("smallPlayer").hidden =
      (!panel.hidden && !$("freePanel").hidden) || !playing;
    $("reopen").textContent = playing ? "♫ " + playing.title : "";
    $("quickPlay").textContent = audio.paused ? "Phát tiếp" : "Tạm dừng";
  }
  function stop() {
    attempt++;
    playing = null;
    order = [];
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    $("trackTitle").textContent = "Chọn bài để nghe";
    mini();
  }
  function draw() {
    mini();
    const list = mode === "saved" ? saved : results;
    $("favorites").textContent =
      mode === "saved"
        ? "‹ Kết quả tìm kiếm"
        : "♡ Đã lưu chung (" + saved.length + ")";
    $("previous").disabled = $("nextSong").disabled = !(
      order.length || list.length
    );
    $("queue").replaceChildren();
    for (const item of list) {
      const row = document.createElement("div"),
        btn = document.createElement("button"),
        info = document.createElement("small"),
        heart = document.createElement("button"),
        active = playing?.id === item.id,
        stored = saved.find((t) => t.id === item.id);
      row.className = "songRow" + (active ? " active" : "");
      btn.textContent = (active && !audio.paused ? "Ⅱ " : "▶ ") + item.title;
      const t = Math.floor(item.duration / 1000);
      info.textContent =
        item.artist +
        " · " +
        Math.floor(t / 60) +
        ":" +
        String(t % 60).padStart(2, "0");
      btn.append(info);
      btn.onclick = () => play(item, list);
      heart.className = "theme";
      heart.textContent = stored ? "♥ Đã lưu" : "♡ Lưu";
      heart.disabled = !!stored && stored.author !== user?.id;
      heart.onclick = async () => {
        const who = user;
        if (stored && !confirm("Bỏ bài này khỏi danh sách chung?")) return;
        heart.disabled = true;
        try {
          if (stored) await request(db + "?id=eq." + item.id, null, "DELETE");
          else {
            const { id, title, artist, duration } = item;
            await request(db, { id, title, artist, duration });
          }
          if (user === who) {
            await refresh();
            if (user === who)
              note(
                stored ? "Đã bỏ khỏi danh sách chung." : "Đã lưu cho cả hai.",
              );
          }
        } catch {
          if (user === who)
            note("Chưa cập nhật được danh sách chung. Hãy thử lại.");
        } finally {
          heart.disabled = false;
        }
      };
      row.append(btn, heart);
      $("queue").append(row);
    }
  }
  async function refresh() {
    if (!user) return;
    const n = ++loadId;
    try {
      const rows = await (
        await request(
          db + "?select=id,title,artist,duration,author&order=created_at.desc",
        )
      ).json();
      if (n !== loadId) return;
      if (JSON.stringify(rows) !== JSON.stringify(saved)) {
        saved = rows;
        draw();
        if (mode === "saved") note(saved.length + " bài đã lưu chung.");
      }
    } catch {
      if (n === loadId && mode === "saved")
        note("Không tải được danh sách chung.");
    }
  }
  async function search() {
    const q = $("findSong").value.trim();
    if (!q || !user) return;
    const n = ++generation;
    mode = "search";
    results = [];
    draw();
    note("Đang tìm…");
    try {
      const data = await lookup(
        "?" +
          new URLSearchParams({
            q,
            license: "cc0",
            source: "freesound",
            length: "medium,long",
            page_size: "20",
            mature: "false",
          }),
      );
      if (n !== generation) return;
      results = data.results.map(track).filter(Boolean);
      draw();
      $("queue").scrollTop = 0;
      note(
        results.length
          ? results.length + " kết quả · Chọn tên bài để nghe."
          : "Không tìm thấy bản CC0 phù hợp. Thử tên khác hoặc từ khóa Piano.",
      );
    } catch (e) {
      if (n === generation)
        note(
          e.message === "limit"
            ? "Đã đạt giới hạn tìm kiếm. Vui lòng thử lại sau."
            : "Không kết nối được kho âm thanh. Vui lòng thử lại.",
        );
    }
  }
  async function play(item, list, restart = false) {
    if (!item || !user) return;
    if (!restart && playing?.id === item.id && audio.src && !audio.error) {
      if (!audio.paused) audio.pause();
      else audio.play().catch(() => note("Nhấn phát trên thanh nhạc."));
      return;
    }
    const n = ++attempt;
    audio.pause();
    audio.onerror = null;
    audio.removeAttribute("src");
    audio.load();
    playing = item;
    order = list;
    draw();
    $("trackTitle").textContent = item.title;
    note("Đang mở bài…");
    try {
      const verified = item.url
        ? item
        : track(await lookup(encodeURIComponent(item.id) + "/"));
      if (n !== attempt) return;
      if (!verified || verified.id !== item.id) throw Error();
      audio.onerror = () => {
        if (n === attempt)
          note("Nguồn không phát được bài này. Hãy chọn bài khác.");
      };
      audio.src = verified.url;
      await audio.play();
    } catch (e) {
      if (n === attempt)
        note(
          e.name === "NotAllowedError"
            ? "Nhấn phát trên thanh nhạc để nghe."
            : "Không thể mở bài. Thử kết quả khác.",
        );
    }
  }
  function move(step) {
    const list = order.length ? order : mode === "saved" ? saved : results;
    if (list.length)
      play(
        list[
          playing
            ? (list.findIndex((t) => t.id === playing.id) +
                step +
                list.length) %
              list.length
            : step === 1
              ? 0
              : list.length - 1
        ],
        list,
        true,
      );
  }
  audio.onplaying = () => {
    if (playing) {
      note("Đang phát · " + playing.artist);
      draw();
    }
  };
  audio.onpause = draw;
  audio.onended = () => {
    if (order.length > 1) move(1);
  };
  $("quickPlay").onclick = () => play(playing, order);
  $("nextSong").onclick = () => move(1);
  $("previous").onclick = () => move(-1);
  $("discover").onsubmit = (e) => {
    e.preventDefault();
    search();
  };
  $("suggest")
    .querySelectorAll("button")
    .forEach(
      (b) =>
        (b.onclick = () => {
          $("findSong").value = b.textContent;
          search();
        }),
    );
  $("favorites").onclick = () => {
    generation++;
    mode = mode === "saved" ? "search" : "saved";
    draw();
    $("queue").scrollTop = 0;
    note(
      mode === "saved"
        ? saved.length + " bài đã lưu chung."
        : "Nhập tên bài để tìm.",
    );
    refresh();
  };
  let vnRun = 0,
    chart = null,
    loaded = false;
  const vnMsg = (t) => ($("vnStatus").textContent = t);
  function paint(rows, ranked) {
    const box = $("vnList");
    box.replaceChildren();
    box.scrollTop = 0;
    vnMsg(
      !rows.length
        ? "Không tìm thấy bài. Thử tên khác hoặc chọn Tất cả."
        : ranked
          ? "Top " + rows.length + " · iTunes Việt Nam"
          : rows.length + " kết quả · iTunes Việt Nam",
    );
    rows.forEach(([song, artist], i) => {
      const row = document.createElement("div"),
        number = document.createElement("b"),
        info = document.createElement("div"),
        small = document.createElement("small");
      row.className = "vnSong";
      number.textContent = ranked ? String(i + 1).padStart(2, "0") : "♫";
      info.textContent = song;
      small.textContent = artist;
      info.append(small);
      row.append(number, info);
      box.append(row);
    });
  }
  async function catalog() {
    if (!user) return;
    const q = $("vnQuery").value.trim(),
      n = ++vnRun;
    const params = new URLSearchParams({
      country: "VN",
      media: "music",
      entity: "song",
      term: q,
      limit: 40,
    });
    if ($("searchType").value) params.set("attribute", $("searchType").value);
    if (!q && chart && Date.now() - chart.time < 600000) {
      paint(chart.rows, true);
      return;
    }
    $("vnList").replaceChildren();
    vnMsg("Đang tra cứu…");
    try {
      const response = await fetch(
        "https://itunes.apple.com/" +
          (q ? "search?" + params : "vn/rss/topsongs/limit=50/json"),
        {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(14000),
        },
      );
      if (!response.ok) throw Error();
      const data = await response.json();
      if (n !== vnRun) return;
      const rows = (
        q
          ? data.results.map((x) => [x.trackName, x.artistName])
          : data.feed.entry.map((x) => [
              x["im:name"].label,
              x["im:artist"].label,
            ])
      ).filter((x) => x[0] && x[1]);
      if (!q) chart = { time: Date.now(), rows };
      loaded = true;
      paint(rows, !q);
    } catch {
      if (n === vnRun) {
        loaded = false;
        vnMsg("Chưa kết nối được iTunes. Nhấn Tìm để thử lại.");
      }
    }
  }
  function choose(vn) {
    $("catalog").hidden = !vn;
    $("freePanel").hidden = vn;
    $("vnMode").setAttribute("aria-pressed", String(vn));
    $("freeMode").setAttribute("aria-pressed", String(!vn));
    mini();
    if (vn && !loaded && user && !panel.hidden) catalog();
  }
  $("vnMode").onclick = () => choose(true);
  $("freeMode").onclick = () => choose(false);
  $("vnForm").onsubmit = (e) => {
    e.preventDefault();
    catalog();
  };
  $("chartBtn").onclick = () => {
    $("vnQuery").value = "";
    catalog();
  };
  $("searchType").onchange = () => {
    if ($("vnQuery").value.trim()) catalog();
  };
  function toggle() {
    panel.hidden = !panel.hidden;
    $("music").setAttribute("aria-expanded", String(!panel.hidden));
    mini();
    if (!panel.hidden && user) {
      refresh();
      if (!$("catalog").hidden && !loaded) catalog();
    }
  }
  $("music").onclick = $("hideMusic").onclick = toggle;
  $("reopen").onclick = () => {
    choose(false);
    if (panel.hidden) toggle();
  };
  setInterval(() => {
    if (user && !panel.hidden && !document.hidden) refresh();
  }, 6000);
  return (next) => {
    generation++;
    loadId++;
    user = next;
    vnRun++;
    loaded = false;
    $("vnList").replaceChildren();
    $("vnQuery").value = "";
    vnMsg("");
    choose(true);
    stop();
    saved = [];
    results = [];
    mode = "search";
    $("findSong").value = "";
    draw();
    note("");
    $("musicBody").hidden = !user;
    $("musicLogin").style.display = user ? "none" : "inline-block";
    if (user && !panel.hidden) setTimeout(refresh, 0);
  };
};
window.setupJournal = function (request) {
  const $ = (id) => document.getElementById(id),
    api = "/rest/v1/pk_entries";
  let user = null;
  const channels = [
    {
      box: $("entries"),
      note: $("entryNote"),
      more: $("moreEntries"),
      form: $("writeEntry"),
    },
  ];
  function element(tag, label) {
    const n = document.createElement(tag);
    n.textContent = label;
    return n;
  }
  function draw(c, rows) {
    const fragment = document.createDocumentFragment();
    for (const r of rows.slice(0, c.limit)) {
      const item = element("article", ""),
        head = element("header", ""),
        own = r.author === user.id;
      item.className = "journalRow";
      const timestamp = new Date(r.created_at).toLocaleString("vi-VN", {
        dateStyle: "short",
        timeStyle: "short",
      });
      head.append(
        element(
          "small",
          (own ? "Bạn" : "Người ấy") + " · " + "Điều ước" + " · " + timestamp,
        ),
      );
      if (own) {
        const del = element("button", "Xóa");
        del.className = "theme";
        del.onclick = async () => {
          if (!confirm("Xóa điều ước này của bạn cho cả hai?")) return;
          const owner = user;
          del.disabled = true;
          try {
            await request(
              api + "?id=eq." + encodeURIComponent(r.id),
              null,
              "DELETE",
            );
            if (user === owner) {
              c.note.textContent = "Đã xóa.";
              sync(c);
            }
          } catch {
            if (user === owner)
              c.note.textContent = "Không thể xóa. Hãy thử lại.";
          } finally {
            del.disabled = false;
          }
        };
        head.append(del);
      }
      item.append(head);
      item.append(element("p", r.body));
      fragment.append(item);
    }
    if (!rows.length) fragment.append(element("p", "Chưa có điều ước nào."));
    c.box.replaceChildren(fragment);
    c.more.hidden = rows.length <= c.limit;
  }
  async function sync(c) {
    if (!user) return;
    const n = ++c.seq,
      owner = user;
    try {
      const rows = await (
        await request(
          api +
            "?select=id,author,kind,body,track,created_at&kind=" +
            "eq.wish" +
            "&order=created_at.desc,id.desc&limit=" +
            (c.limit + 1),
        )
      ).json();
      if (owner !== user || n !== c.seq) return;
      const stamp = rows.map((r) => r.id).join() + ":" + c.limit;
      if (stamp !== c.stamp) {
        draw(c, rows);
        c.stamp = stamp;
      }
      if (c.note.textContent.startsWith("Mất kết nối")) c.note.textContent = "";
    } catch {
      if (owner === user && n === c.seq)
        c.note.textContent = "Mất kết nối. Đang thử lại…";
    }
  }
  for (const c of channels) {
    c.more.onclick = () => {
      c.limit += 10;
      sync(c);
    };
    c.form.onsubmit = async (e) => {
      e.preventDefault();
      const owner = user;
      if (!owner) return;
      const button = c.form.querySelector("button.btn"),
        payload = {};
      {
        payload.kind = "wish";
        payload.body = $("entryText").value.trim();
        if (!payload.body) {
          c.note.textContent = "Hãy viết vài dòng trước khi lưu.";
          return;
        }
      }
      button.disabled = true;
      c.note.textContent = "Đang lưu…";
      const fields = [...c.form.querySelectorAll("input,textarea,select")];
      fields.forEach((f) => (f.disabled = true));
      try {
        await request(api, payload);
        if (owner !== user) return;
        c.form.reset();

        c.note.textContent = "Đã lưu điều ước cho cả hai.";
        c.box.scrollTop = 0;
        await sync(c);
      } catch {
        if (owner === user)
          c.note.textContent =
            "Chưa lưu được. Nội dung vẫn ở ô viết, hãy thử lại.";
      } finally {
        if (owner === user) {
          button.disabled = false;
          fields.forEach((f) => (f.disabled = false));
        }
      }
    };
  }
  const dialog = $("thoughts"),
    saved = $("savedWishes"),
    view = $("viewWishes");
  let afterLogin = false;
  function showList(show) {
    saved.hidden = !show;
    view.textContent = show ? "Ẩn điều ước" : "Xem điều ước";
    view.setAttribute("aria-expanded", String(show));
    if (show) {
      if (!channels[0].stamp) $("entries").textContent = "Đang tải…";
      sync(channels[0]);
    }
  }
  function openWish() {
    showList(false);
    $("entryNote").textContent = "";
    dialog.showModal();
    $("entryText").focus();
  }
  $("wishBtn").onclick = () => {
    if (user) openWish();
    else {
      afterLogin = true;
      location.hash = "shared";
      $("notice").textContent = "Đăng nhập để viết và xem điều ước.";
      $("login").querySelector("input").focus();
    }
  };
  view.onclick = () => showList(saved.hidden);
  $("closeWish").onclick = () => dialog.close();
  dialog.onclose = () => showList(false);
  function tick() {
    if (!user || document.hidden) return;
    if (dialog.open && !saved.hidden) sync(channels[0]);
  }
  setInterval(tick, 6000);
  document.addEventListener("visibilitychange", tick);

  return (next) => {
    user = next;
    if (dialog.open) dialog.close();
    for (const c of channels) {
      c.seq = 0;
      c.stamp = null;
      c.limit = 10;
      c.box.replaceChildren();
      c.note.textContent = "";
      c.more.hidden = true;
      c.form.reset();
      for (const field of c.form.elements) field.disabled = false;
    }
    if (user && afterLogin) {
      afterLogin = false;
      setTimeout(() => {
        if (user && !dialog.open) openWish();
      }, 0);
    }
    if (user) setTimeout(tick, 0);
  };
};
