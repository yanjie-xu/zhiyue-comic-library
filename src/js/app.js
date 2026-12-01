const main = document.querySelector("#main");
const libraryName = "指月漫画馆 · Zhiyue Comic Library";
let library;
const preferences = { zoom: false };
let preloadTimer;

function el(tag, props = {}, ...items) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined) node.setAttribute(key, value);
  }
  node.append(...items.flat().filter(item => item !== undefined));
  return node;
}

const en = (text, className) => el("span", { lang: "en", class: className }, text);
const sub = text => en(text, "sub");
const link = (href, label, props) => el("a", { href, ...props }, label);
const button = (label, action, props) => el("button", { type: "button", class: "button", "data-action": action, ...props }, label);

function route() {
  const query = new URLSearchParams(location.search);
  return { bookId: query.get("book"), episodeId: query.get("episode"), embed: query.get("embed") === "true" };
}

function url(book, episode, embed = false) {
  const query = new URLSearchParams();
  if (book) query.set("book", book.id);
  if (episode) query.set("episode", episode.id);
  if (embed) query.set("embed", "true");
  return query.size ? "./?" + query : "./";
}

function chapterLink(book, episode, embed, label, props = {}) {
  return link(url(book, episode, embed), label, { "data-route": "", ...props });
}

function artwork(src, alt = "", props = {}) {
  return el("img", { src, alt, decoding: "async", ...props });
}

function sectionTitle(id, zh, english) {
  return el("div", { class: "section-head" }, el("h2", { id }, zh), en(english));
}

function home() {
  const books = library.books;
  const recent = books.flatMap(book => book.episodes.map(episode => ({ book, episode })))
    .sort((a, b) => b.episode.published_at.localeCompare(a.episode.published_at) || Number(b.episode.id) - Number(a.episode.id));
  const heroArtwork = library.cover ?
    el("div", { class: "hero-art" }, artwork(library.cover, "", { fetchpriority: "high" })) :
    books[0] ? chapterLink(books[0], null, false, artwork(books[0].cover, books[0].title_zh + " / " + books[0].title_en),
      { class: "hero-art" }) : undefined;
  const hero = el("section", { class: "hero" }, el("div", { class: "shell hero-inner" },
    el("div", {}, el("h1", {}, "指月漫画馆", en("Zhiyue Comic Library")),
      el("p", {}, "以漫画阅读佛教经典、颂词问答与故事。", sub("Read Buddhist classics, verse notes and stories through bilingual comics.")),
      recent[0] ? chapterLink(recent[0].book, recent[0].episode, false, "读最新一期 / Read latest", { class: "button primary" }) :
        link("#shelf", "浏览书架 / Browse the shelf", { class: "button primary" })),
    heroArtwork));
  const cards = books.map(book => chapterLink(book, null, false, [
    artwork(book.cover, "", { loading: "lazy", width: "110", height: "110" }),
    el("div", {}, el("h3", {}, book.title_zh), sub(book.title_en),
      el("small", {}, book.series_zh + " / ", en(book.series_en)), el("p", {}, `${book.episodes.length} 期 · ${book.episodes.length} issues`))
  ], { class: "book-card" }));
  const items = recent.slice(0, 5).map(({ book, episode }) => el("li", {}, chapterLink(book, episode, false, [
    el("span", { class: "issue-num" }, episode.id),
    el("div", {}, el("strong", {}, episode.title_zh), sub(episode.title_en), books.length > 1 ? el("small", {}, book.title_zh, " / ", en(book.title_en)) : undefined),
    el("time", { datetime: episode.published_at }, el("small", {}, episode.published_at))
  ])));
  main.append(hero, el("div", { class: "shell sections" },
    el("section", { id: "shelf", "aria-labelledby": "shelf-title" }, sectionTitle("shelf-title", "漫画书架", "Bookshelf"),
      cards.length ? el("div", { class: "shelf" }, cards) : el("p", {}, "作品整理中。", sub("Comics are being prepared."))),
    el("section", { id: "recent", "aria-labelledby": "recent-title" }, sectionTitle("recent-title", "最近更新", "Recent updates"),
      items.length ? el("ul", { class: "recent-list" }, items) : el("p", {}, "暂无更新。", sub("No published issues yet.")))));
}

function unavailable(title, description, recovery, embed = false) {
  main.append(el("section", { class: "shell message" }, el("h1", {}, title), el("p", {}, description),
    recovery, embed ? link("./", "独立打开漫画馆 / Open library", { class: "button", target: "_blank", rel: "noopener" }) : undefined));
}

function issueControls(book, index, embed) {
  const step = (episode, label, direction) => episode ?
    chapterLink(book, episode, embed, label, { class: "button", "data-step": direction }) :
    el("span", { class: "button", "aria-disabled": "true" }, label);
  return [
    step(book.episodes[index + 1], "上一期 / Previous", "previous"),
    step(book.episodes[index - 1], "下一期 / Next", "next"),
    link("#directory", "目录 / Contents", { class: "button", "data-directory": "" })
  ];
}

function imageFor(episode) {
  const image = episode.comic;
  const fallback = image.variants.find(([, width]) => width >= 900) ?? image.variants.at(-1);
  return artwork(preferences.zoom ? image.zoom : fallback[0], episode.alt_zh + " / " + episode.alt_en, {
    width: image.width, height: image.height, fetchpriority: "high",
    srcset: preferences.zoom ? undefined : image.variants.map(([src, width]) => `${src} ${width}w`).join(", "),
    sizes: preferences.zoom ? undefined : "(max-width: 690px) calc(100vw - 12px), (max-width: 984px) calc(100vw - 64px), 920px",
    "data-episode": episode.id
  });
}

function updateSizes(spread) {
  const pictures = spread.querySelectorAll("img[srcset]");
  for (const picture of pictures) {
    const width = Math.ceil(picture.getBoundingClientRect().width);
    if (width > 0) picture.sizes = width + "px";
  }
}

const sizeObserver = new ResizeObserver(entries => entries.forEach(({ target }) => updateSizes(target)));

function comic(book, episode, index, embed, animate) {
  document.title = `${episode.title_zh} · ${episode.id} · ${libraryName}`;
  if (!embed) {
    const chinese = book.description_zh.split(/\n\s*\n/);
    const english = book.description_en.split(/\n\s*\n/);
    const description = Array.from({ length: Math.max(chinese.length, english.length) }, (_, i) =>
      el("p", {}, chinese[i], english[i] ? sub(english[i]) : undefined));
    main.append(el("section", { class: "shell book-head" }, artwork(book.cover, "", { class: "cover", width: "120", height: "120" }),
      el("div", {}, el("h1", {}, book.title_zh, sub(book.title_en)),
        el("p", {}, book.series_zh, " / ", en(book.series_en), " · ", `最新第 ${book.latest} 期 / Latest ${book.latest}`),
        el("div", { class: "book-description" }, description),
        el("div", { class: "book-links" },
          chapterLink(book, book.episodes.at(-1), false, "从第一期开始 / Start here", { class: "button" }),
          link("./", "返回漫画馆 / Library", { class: "button" })))));
  }
  const heading = el("h2", { id: "issue-title", tabindex: "-1" }, `${episode.id}  ${episode.title_zh}`, sub(episode.title_en));
  const reader = el("section", { class: "shell reader", "aria-labelledby": "issue-title", "data-zoom": preferences.zoom });
  const readerHead = el("header", { class: "reader-head" }, heading);
  if (episode.draft) readerHead.append(el("p", { class: "notice" }, "本地草稿预览 / Local draft preview"));
  if (episode.description_zh || episode.description_en) readerHead.append(el("p", {}, episode.description_zh, episode.description_en ? sub(episode.description_en) : undefined));
  const shareUrl = new URL(url(book, episode), location.href).href;
  const share = button("分享 / Share", "share");
  const fullImage = preferences.zoom ? link(episode.comic.zoom, "打开原尺寸 / Open full-size image", { class: "button", target: "_blank", rel: "noopener" }) : undefined;
  share.dataset.url = shareUrl;
  const controls = el("nav", { class: "controls", "aria-label": "阅读工具 / Reading controls" },
    ...issueControls(book, index, embed), chapterLink(book, null, embed, "最新一期 / Latest", { class: "button" }),
    button(preferences.zoom ? "退出高清 / Exit HD" : "高清放大 / HD zoom", "zoom", { "aria-pressed": preferences.zoom }),
    fullImage, share, link(shareUrl, "独立阅读 / Open reader", { class: "button primary", target: "_blank", rel: "noopener" }));
  const status = el("p", { class: "status", role: "status" });
  const spread = el("div", { class: animate ? "spread turn" : "spread" },
    el("figure", {}, imageFor(episode)));
  const lower = el("nav", { class: "end-controls", "aria-label": "期数导航 / Issue navigation" }, ...issueControls(book, index, embed));
  const listing = el("ul", { class: "directory-list" }, book.episodes.map(item => el("li", {},
    chapterLink(book, item, embed, [el("span", { class: "issue-num" }, item.id), el("div", {}, item.title_zh, sub(item.title_en))],
      { "aria-current": item === episode ? "page" : undefined }))));
  const select = el("select", { "aria-label": "按期数跳转 / Jump to issue" }, book.episodes.map(item =>
    el("option", { value: url(book, item, embed), selected: item === episode ? "" : undefined }, `${item.id} · ${item.title_zh} / ${item.title_en}`)));
  select.addEventListener("change", () => navigate(select.value));
  const directory = el("details", { class: "directory", id: "directory", open: "" }, el("summary", {}, "往期目录 / Issue directory"), select, listing);
  reader.append(readerHead, controls, status, spread, lower);
  if (episode.transcript_zh || episode.transcript_en || episode.verse_zh || episode.verse_en) {
    reader.append(el("details", { class: "transcript" }, el("summary", {}, "颂词与文字稿 / Verse and transcript"),
      ["verse_zh", "verse_en", "transcript_zh", "transcript_en"].map(key =>
        episode[key] ? el("p", { lang: key.endsWith("_en") ? "en" : "zh-Hans" }, episode[key]) : undefined)));
  }
  if (episode.credits) reader.append(el("p", {}, episode.credits));
  reader.append(directory);
  main.append(reader);
  updateSizes(spread);
  sizeObserver.observe(spread);
  if (!navigator.connection?.saveData) {
    preloadTimer = setTimeout(() => {
      const adjacent = book.episodes[index - 1] ?? book.episodes[index + 1];
      if (adjacent) {
        const preload = new Image();
        preload.fetchPriority = "low";
        preload.src = adjacent.comic.variants[0][0];
      }
    }, 1400);
  }
}

function render({ animate = false, focus = false } = {}) {
  clearTimeout(preloadTimer);
  sizeObserver.disconnect();
  const { bookId, episodeId, embed } = route();
  document.documentElement.classList.toggle("embed", embed);
  document.title = libraryName;
  main.replaceChildren();
  const book = library.books.find(item => item.id === bookId);
  const index = book?.episodes.findIndex(item => item.id === (episodeId ?? book.latest));
  if (!bookId && !episodeId) home();
  else if (!book) unavailable("找不到漫画书 / Book unavailable",
    "请检查书籍链接，或回到漫画馆。 / Check the link or return to the library.",
    link("./", "返回漫画馆 / Library", { class: "button" }), embed);
  else if (index < 0) unavailable("找不到这一期 / Issue unavailable",
    "请检查期数，或打开最新一期和往期目录。 / Check the issue number or open the latest issue and directory.",
    chapterLink(book, null, embed, "打开最新一期 / Open latest", { class: "button primary" }), embed);
  else comic(book, book.episodes[index], index, embed, animate);
  if (focus) main.querySelector("#issue-title")?.focus({ preventScroll: true });
}

function navigate(href) {
  const destination = new URL(href, location.href);
  if (destination.href !== location.href) history.pushState({}, "", destination);
  render({ animate: true, focus: true });
  const target = main.querySelector("#issue-title");
  if (target) target.scrollIntoView({ block: "start" });
  else window.scrollTo(0, 0);
}

main.addEventListener("click", async event => {
  const directoryLink = event.target.closest("[data-directory]");
  if (directoryLink) document.querySelector("#directory").open = true;
  const anchor = event.target.closest("a[data-route]");
  if (anchor && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    navigate(anchor.href);
    return;
  }
  const target = event.target.closest("button[data-action]");
  if (!target) return;
  if (target.dataset.action === "share") {
    const status = main.querySelector(".status");
    try {
      await navigator.clipboard.writeText(target.dataset.url);
      status.textContent = "已复制链接 / Link copied";
    } catch {
      const field = el("input", { value: target.dataset.url, readonly: "", "aria-label": "本期链接 / Issue link" });
      status.replaceChildren(field);
      field.select();
    }
    return;
  }
  if (target.dataset.action === "zoom") preferences.zoom = !preferences.zoom;
  const scrollY = window.scrollY;
  render();
  main.querySelector(`[data-action="${target.dataset.action}"]`)?.focus({ preventScroll: true });
  window.scrollTo(0, scrollY);
});

document.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target.closest("input, select, textarea, button, summary, [contenteditable]")) return;
  const step = { ArrowLeft: "previous", ArrowRight: "next" }[event.key];
  const anchor = step && main.querySelector(`[data-step="${step}"]`);
  if (anchor) {
    event.preventDefault();
    navigate(anchor.href);
  }
});

window.addEventListener("popstate", () => render());
try {
  const response = await fetch("./library.json");
  if (!response.ok) throw new Error("Could not load library");
  library = await response.json();
  render();
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
} catch {
  main.replaceChildren();
  unavailable("暂时无法打开漫画馆 / Library unavailable",
    "请重新载入页面。 / Reload the page to try again.", link(location.href, "重新载入 / Reload", { class: "button" }));
}
