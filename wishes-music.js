window.setupMusic = function (request) {
  const $ = (id) => document.getElementById(id),
    audio = $("player"),
    panel = $("library"),
    root = "/storage/v1/object/",
    bucket = "pk-music";
  const types = {
    mp3: "audio/mpeg",
    m4a: "audio/mp4",
    wav: "audio/wav",
    ogg: "audio/ogg",
    flac: "audio/flac",
    aac: "audio/aac",
    webm: "audio/webm",
  };
  let user = null,
    tracks = [],
    current = "",
    url = "",
    seq = 0,
    listing = 0;
  const note = (msg) => ($("musicStatus").textContent = msg);
  function title(name) {
    try {
      return new TextDecoder().decode(
        Uint8Array.from(
          atob(
            name
              .slice(74, name.lastIndexOf("."))
              .replaceAll("-", "+")
              .replaceAll("_", "/"),
          ),
          (c) => c.charCodeAt(0),
        ),
      );
    } catch {
      return "Bản nhạc";
    }
  }
  function remember() {
    if (user && current && url)
      try {
        localStorage.setItem(
          "pk-last-" + user.id,
          JSON.stringify({
            name: current,
            time: audio.ended ? 0 : audio.currentTime,
          }),
        );
      } catch {}
  }
  function last() {
    try {
      return JSON.parse(localStorage.getItem("pk-last-" + user.id)) || {};
    } catch {
      return {};
    }
  }
  function stop() {
    remember();
    seq++;
    current = "";
    audio.onloadedmetadata = null;
    audio.onerror = null;
    audio.removeAttribute("src");
    audio.load();
    if (url) URL.revokeObjectURL(url);
    url = "";
    $("trackTitle").textContent = "Chọn bài để nghe";
    $("music").textContent = "♫ Nhạc";
  }
  function render() {
    $("queue").replaceChildren();
    $("previous").disabled = $("nextSong").disabled = !tracks.length;
    const recent = last();
    for (const name of tracks) {
      const row = document.createElement("div"),
        play = document.createElement("button"),
        del = document.createElement("button");
      row.className = "songRow" + (name === current ? " active" : "");
      play.textContent =
        (current === name && !audio.paused ? "Ⅱ  " : "▶  ") +
        title(name) +
        (recent.name === name && !current ? " · Nghe tiếp" : "");
      play.onclick = () => listen(name);
      del.className = "theme";
      del.textContent = "Xóa";
      del.setAttribute("aria-label", "Xóa " + title(name));
      del.onclick = async () => {
        const owner = user;
        if (
          !confirm("Xóa “" + title(name) + "” khỏi thư viện trên mọi thiết bị?")
        )
          return;
        del.disabled = true;
        try {
          const result = await (
            await request(root + bucket, { prefixes: [name] }, "DELETE")
          ).json();
          if (owner !== user) return;
          if (!result.length) throw Error();
          if (name === current) stop();
          await load();
        } catch {
          if (owner === user) note("Chưa xóa được bài này. Hãy thử lại.");
        } finally {
          del.disabled = false;
        }
      };
      row.append(play);
      if (name.startsWith(user.id + "-")) row.append(del);
      $("queue").append(row);
    }
  }
  async function load(quiet = false) {
    const n = ++listing,
      owner = user;
    if (!owner) return;
    try {
      const all = [];
      let rows;
      do {
        rows = await (
          await request(root + "list/" + bucket, {
            prefix: "",
            limit: 100,
            offset: all.length,
            sortBy: { column: "created_at", order: "desc" },
          })
        ).json();
        if (n !== listing || owner !== user) return;
        all.push(...rows);
      } while (rows.length === 100);
      const updated = all
        .map((r) => r.name)
        .filter((name) =>
          /^[a-z0-9-]{36}-[a-z0-9-]{36}-[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(name),
        );
      if (quiet && updated.join() === tracks.join()) return;
      tracks = updated;
      if (current && !tracks.includes(current)) stop();
      render();
      note(
        tracks.length
          ? tracks.length + " bài đã lưu"
          : "Chưa có tệp nhạc chung.",
      );
    } catch {
      if (n === listing) note("Chưa tải được thư viện. Hãy mở lại mục Nhạc.");
    }
  }
  async function listen(name, restart = false) {
    if (!name || !user) return;
    if (name === current && url && !restart) {
      if (!audio.paused) audio.pause();
      else audio.play().catch(() => note("Nhấn phát trên thanh nhạc để nghe."));
      return;
    }
    stop();
    const n = seq;
    current = name;
    note("Đang tải bài…");
    $("trackTitle").textContent = title(name);
    try {
      const blob = await (
        await request(root + "authenticated/" + bucket + "/" + name)
      ).blob();
      if (n !== seq) return;
      const saved = last();
      audio.onloadedmetadata = () => {
        if (
          !restart &&
          saved.name === name &&
          saved.time > 0 &&
          saved.time < audio.duration - 2
        )
          audio.currentTime = saved.time;
      };
      audio.onerror = () => {
        if (n === seq)
          note("Trình duyệt không phát được tệp này. Hãy thử MP3.");
      };
      audio.src = url = URL.createObjectURL(blob);
      note(tracks.length + " bài đã lưu");
      render();
      await audio.play();
    } catch (e) {
      if (n === seq)
        note(
          e.name === "NotAllowedError"
            ? "Nhấn phát trên thanh nhạc để nghe."
            : "Không thể mở bài này. Kiểm tra mạng và định dạng tệp.",
        );
    }
  }
  function move(step) {
    if (tracks.length)
      listen(
        tracks[
          (Math.max(0, tracks.indexOf(current)) + step + tracks.length) %
            tracks.length
        ],
        true,
      );
  }
  $("nextSong").onclick = () => (current ? move(1) : listen(tracks[0]));
  $("previous").onclick = () => (current ? move(-1) : listen(tracks.at(-1)));
  audio.onended = () => {
    if (tracks.length > 1) move(1);
  };
  audio.onplay = () => {
    $("music").textContent = "♫ Đang phát";
    render();
  };
  audio.onpause = () => {
    remember();
    $("music").textContent = "♫ Nhạc";
    render();
  };
  window.addEventListener("pagehide", remember);
  setInterval(() => {
    if (!audio.paused) remember();
  }, 5000);
  $("pickSongs").onclick = () => $("song").click();
  $("song").onchange = async (e) => {
    const owner = user,
      files = [...e.target.files];
    e.target.value = "";
    if (!owner || !files.length) return;
    $("pickSongs").disabled = true;
    let saved = 0;
    for (const [i, f] of files.entries()) {
      if (owner !== user) return;
      note("Đang lưu bài " + (i + 1) + "/" + files.length + "…");
      const ext = f.name.split(".").pop().toLowerCase();
      if (!Object.hasOwn(types, ext) || !f.size || f.size > 26214400) continue;
      const label =
        Array.from(f.name.slice(0, -ext.length - 1).normalize("NFC"))
          .slice(0, 110)
          .join("") || "Bản nhạc";
      const enc = btoa(String.fromCharCode(...new TextEncoder().encode(label)))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replace(/=+$/, "");
      try {
        await request(
          root +
            bucket +
            "/" +
            owner.id +
            "-" +
            crypto.randomUUID() +
            "-" +
            enc +
            "." +
            ext,
          f.slice(0, f.size, types[ext]),
        );
        saved++;
      } catch {}
    }
    if (owner !== user) return;
    $("pickSongs").disabled = false;
    await load();
    if (owner === user)
      note(
        "Đã lưu " +
          saved +
          "/" +
          files.length +
          " bài." +
          (saved < files.length
            ? " Kiểm tra định dạng, dung lượng và mạng."
            : " Chọn bài để nghe."),
      );
  };
  function toggle() {
    panel.hidden = !panel.hidden;
    $("music").setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden && user) load();
  }
  setInterval(() => {
    if (user && !panel.hidden && !document.hidden && !$("pickSongs").disabled)
      load(true);
  }, 6000);
  document.addEventListener("visibilitychange", () => {
    if (user && !panel.hidden && !document.hidden) load(true);
  });
  $("music").onclick = toggle;
  $("hideMusic").onclick = toggle;
  return (next) => {
    stop();
    user = next;
    listing++;
    tracks = [];
    render();
    note("");
    $("pickSongs").disabled = false;
    $("musicBody").hidden = !user;
    $("musicLogin").hidden = !!user;
    $("musicLogin").style.display = user ? "none" : "inline-block";
    if (user && !panel.hidden) setTimeout(load, 0);
  };
};

window.setupJournal = function (request) {
  const $ = (id) => document.getElementById(id),
    api = "/rest/v1/pk_entries";
  let user = null;
  const channels = [
    {
      link: false,
      box: $("entries"),
      note: $("entryNote"),
      more: $("moreEntries"),
      form: $("writeEntry"),
    },
    {
      link: true,
      box: $("spotifyList"),
      note: $("linkNote"),
      more: $("moreLinks"),
      form: $("saveTrack"),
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
          (own ? "Bạn" : "Người ấy") +
            " · " +
            (c.link ? "Spotify" : "Điều ước") +
            " · " +
            timestamp,
        ),
      );
      if (own) {
        const del = element("button", "Xóa");
        del.className = "theme";
        del.onclick = async () => {
          if (
            !confirm(
              c.link
                ? "Gỡ liên kết khỏi danh sách chung?"
                : "Xóa điều ước này của bạn cho cả hai?",
            )
          )
            return;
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
      if (c.link) {
        const anchor = element("a", r.body + " ↗");
        anchor.href =
          "https://open.spotify.com/track/" + encodeURIComponent(r.track);
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        item.append(anchor);
      } else item.append(element("p", r.body));
      fragment.append(item);
    }
    if (!rows.length)
      fragment.append(
        element(
          "p",
          c.link ? "Chưa có bài hát Spotify nào." : "Chưa có điều ước nào.",
        ),
      );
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
            (c.link ? "eq.spotify" : "eq.wish") +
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
      if (c.link) {
        const u = new URL($("songLink").value.trim()),
          match = u.pathname.match(
            /^\/(?:intl-[a-zA-Z-]+\/)?track\/([a-zA-Z0-9]{22})\/?$/,
          );
        if (u.origin !== "https://open.spotify.com" || !match) {
          c.note.textContent =
            "Dùng liên kết bài hát dạng https://open.spotify.com/track/…";
          return;
        }
        payload.track = match[1];
        payload.kind = "spotify";
        payload.body = $("songName").value.trim() || "Bài hát gửi người thương";
      } else {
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

        c.note.textContent = c.link
          ? "Đã lưu cho cả hai."
          : "Đã lưu điều ước cho cả hai.";
        c.box.scrollTop = 0;
        await sync(c);
      } catch {
        if (owner === user)
          c.note.textContent = c.link
            ? "Chưa lưu được. Kiểm tra kết nối hoặc bài đã có trong danh sách."
            : "Chưa lưu được. Nội dung vẫn ở ô viết, hãy thử lại.";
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
    if (!$("library").hidden) sync(channels[1]);
  }
  setInterval(tick, 6000);
  document.addEventListener("visibilitychange", tick);
  $("music").addEventListener("click", () => setTimeout(tick, 0));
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
