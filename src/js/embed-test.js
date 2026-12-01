const form = document.querySelector("form");
const frame = document.querySelector("iframe");
const book = new URLSearchParams(location.search).get("book");
if (book) {
  const query = new URLSearchParams({ book, embed: "true" });
  frame.src = "./?" + query;
}
form.addEventListener("submit", event => {
  event.preventDefault();
  const data = new FormData(form);
  frame.width = data.get("width");
  frame.height = data.get("height");
});
