const assert = require("node:assert/strict");
const vm = require("node:vm");
const source = require("../bilinovel.json")[0];
const ctx = vm.createContext({ source });
vm.runInContext(source.jsLib, ctx);
const rule = code => vm.runInContext(code.replace(/^@js:/, ""), ctx);
const page = (id, n, prev, next) =>
  "<script>var ReadParams={articleid:'7',chapterid:'" + id + "',page:'" + n +
  "',url_previous:'/novel/7/" + prev + ".html',url_next:'/novel/7/" + next + ".html'}</script>";
const pages = {
  "10": page(10, 1, 9, "10_2"),
  "10_2": page(10, 2, 10, 11),
  "11": page(11, 1, 10, 12),
  "12": page(12, 1, 11, 13)
};
let requests = [];
ctx.java = {
  ajax(url) {
    requests.push(url);
    const key = url.split("/").pop().replace(".html", "");
    assert.ok(pages[key], url);
    return pages[key];
  }
};
const link = href => ({
  attr(key, value) {
    assert.equal(key, "href");
    if (value !== undefined) href = value;
    return href;
  }
});
const links = [link("/novel/7/10.html"), link("javascript:cid(1)"),
  link("javascript:cid(0)"), link("/novel/7/13.html")];
function catalog(rows) {
  const anchors = { size: () => rows.length, get: i => rows[i] };
  ctx.org = { jsoup: { Jsoup: { parse: () => ({
    select: css => css.includes("a[href]") ? anchors : rows
  }) } } };
  ctx.src = "";
  const count = requests.length;
  rule(source.ruleToc.chapterList);
  assert.equal(requests.length, count, "目录加载时不应发起章节请求");
}
function open(row) {
  const [path, options] = row.attr("href").split(/,(?=\{)/);
  ctx.result = source.bookSourceUrl + path;
  return rule(JSON.parse(options).js);
}
pages["13"] = page(13, 1, 12, 14);
catalog(links);
assert.equal(open(links[1]), source.bookSourceUrl + "/novel/7/11.html");
assert.equal(open(links[2]), source.bookSourceUrl + "/novel/7/12.html");
const tail = [links[0], link("javascript:cid(0)")];
catalog(tail);
assert.equal(open(tail[1]), source.bookSourceUrl + "/novel/7/11.html");
ctx.src = pages["10"];
assert.equal(rule(source.ruleContent.nextContentUrl), "/novel/7/10_2.html");
ctx.src = pages["10_2"];
assert.equal(rule(source.ruleContent.nextContentUrl), "");
assert.throws(() => ctx.blParams("登录页面"));
assert.throws(() => ctx.blAdjacent("https://example.org/novel/7/10.html", 1));
const first = { info: ctx.blParams(ctx.src), images: 0, value: "abc" };
assert.equal(ctx.blBetterPage(first, { ...first, value: "abcdef" }), true);
assert.equal(ctx.blBetterPage(first, { ...first, value: "wrong" }), false);
assert.equal(ctx.blBetterPage(first, { ...first, info: ctx.blParams(pages["11"]), value: "abcdef" }), false);
assert.equal(ctx.blBetterPage({ ...first, missingImages: true }, { ...first, images: 3 }), true);
assert.throws(() => ctx.blParams(page(10, 1, 9, "10_3")), /分页不连续/);
const saved = new Map();
const storage = {
  get: key => saved.get(key),
  put(key, value, ttl) {
    assert.equal(ttl, 604800);
    saved.set(key, value);
  }
};
const good = { ...first, title: "后记", album: false, value: "正文".repeat(500) };
ctx.blRemember(good, "<p>完整正文</p>", storage);
const short = { ...good, value: good.value.slice(0, 700), suspect: true };
assert.equal(ctx.blRecover(short, storage), "<p>完整正文</p>");
assert.equal(ctx.blRecover({ ...short, title: "前言" }, storage), "");
assert.equal(ctx.blRecover({ ...short, value: "改版正文" }, storage), "");
assert.equal(ctx.blRecover({ ...short, info: ctx.blParams(pages["11"]) }, storage), "");
const album = { ...first, title: "插图", album: true, images: 3 };
ctx.blRemember(album, "<img>", storage);
assert.equal(ctx.blRecover({ ...album, missingImages: true, images: 0 }, storage), "<img>");
console.log("OK: lazy catalog, adjacent chapters, pagination and recovery");
