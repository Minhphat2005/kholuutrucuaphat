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
              .slice(37, name.lastIndexOf("."))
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
            await request(
              root + bucket,
              { prefixes: [owner.id + "/" + name] },
              "DELETE",
            )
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
      row.append(play, del);
      $("queue").append(row);
    }
  }
  async function load() {
    const n = ++listing,
      owner = user;
    if (!owner) return;
    try {
      const all = [];
      let rows;
      do {
        rows = await (
          await request(root + "list/" + bucket, {
            prefix: owner.id + "/",
            limit: 100,
            offset: all.length,
            sortBy: { column: "created_at", order: "desc" },
          })
        ).json();
        if (n !== listing || owner !== user) return;
        all.push(...rows);
      } while (rows.length === 100);
      tracks = all
        .map((r) => r.name)
        .filter((name) =>
          /^[a-z0-9-]{36}-[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(name),
        );
      if (current && !tracks.includes(current)) stop();
      render();
      note(
        tracks.length
          ? tracks.length + " bài đã lưu"
          : "Thêm bài nhạc đầu tiên của bạn để nghe lại lần sau.",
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
        await request(
          root + "authenticated/" + bucket + "/" + user.id + "/" + name,
        )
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
            "/" +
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
