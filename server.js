const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;
const DB_PATH = path.join(ROOT, "data", "db.json");
const ADMIN_PASS = "essence2026";
const ROLES = ["Tank", "Fighter", "Assassin", "Mage", "Marksman", "Support"];
const CATS = ["Skin", "Emblem", "Boost", "Merch"];
const EMO = { Skin: "✨", Emblem: "💠", Boost: "⚡", Merch: "🏳️" };

const Announcement = [
  { name: "Tigreal", role: "Tank", lane: "Roam", note: "Sets the fight. We follow his flicker engage." },
  { name: "Franco", role: "Tank", lane: "Roam", note: "Hook first, talk later. Save suppress for the carry." },
  { name: "Gatotkaca", role: "Tank", lane: "Exp", note: "Taunt the backline, then ult the clump." },
  { name: "Chou", role: "Fighter", lane: "Exp", note: "Kick their marksman into our turret line." },
  { name: "Paquito", role: "Fighter", lane: "Exp", note: "Short trades. Champ stance only when the gank is real." },
  { name: "Aldous", role: "Fighter", lane: "Jungle", note: "Stack quietly. Call the hunt before you fly." },
  { name: "Fanny", role: "Assassin", lane: "Jungle", note: "Cable the side brush. Energy before ego." },
  { name: "Hayabusa", role: "Assassin", lane: "Jungle", note: "Ult the isolated carry, shadow back out." },
  { name: "Ling", role: "Assassin", lane: "Jungle", note: "Walls are the map. Wait for the crowd control to end." },
  { name: "Kagura", role: "Mage", lane: "Mid", note: "Umbrella first. Purify the stun, then walk through them." },
  { name: "Vale", role: "Mage", lane: "Mid", note: "Tornado into the squad knockup." },
  { name: "Lunox", role: "Mage", lane: "Mid", note: "Dark for the burst, light when the tank needs a second life." },
  { name: "Layla", role: "Marksman", lane: "Gold", note: "Late game cannon. Peel her and the map opens." },
  { name: "Beatrix", role: "Marksman", lane: "Gold", note: "Swap guns before the objective, not during the dive." },
  { name: "Brody", role: "Marksman", lane: "Gold", note: "Stack the mark, then the line collapses." },
  { name: "Estes", role: "Support", lane: "Roam", note: "Heals stay on the fighter who is already in." },
  { name: "Angela", role: "Support", lane: "Roam", note: "Attach to the one taking the lord pit." },
  { name: "Floryn", role: "Support", lane: "Roam", note: "Sow the flower early so the ult is already home." }
];

function hashPw(pw, salt) {
  return crypto.scryptSync(String(pw), salt, 32).toString("hex");
}

function clean(value, max) {
  return String(value || "").replace(/[<>]/g, "").trim().slice(0, max);
}

function safePic(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw.slice(0, 500);
  if (/^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i.test(raw) && raw.length <= 300000) return raw;
  return null;
}

function pub(user) {
  return {
    name: user.name,
    nick: user.nick || "",
    pic: user.pic || "",
    gid: user.gid || "",
    role: user.role,
    official: !!user.official,
    admin: !!user.admin,
    at: user.at
  };
}

function seed() {
  const salt = crypto.randomBytes(16).toString("hex");
  const now = Date.now();
  return {
    users: [{
      name: "YeriVermilion",
      nick: "",
      pic: "",
      gid: "",
      role: "Support",
      salt: salt,
      pw: hashPw(ADMIN_PASS, salt),
      official: true,
      admin: true,
      at: now
    }],
    products: [
      { id: "banner", name: "Squad Banner", price: 199, category: "Merch", details: "Custom Mystical Essence banner for the squad lobby.", emoji: "🏳️" },
      { id: "matrix", name: "Emblem Matrix", price: 150, category: "Emblem", details: "A shared emblem page for the roles we actually play.", emoji: "💠" },
      { id: "surge", name: "Battle Surge", price: 80, category: "Boost", details: "One week of extra squad BP nights.", emoji: "⚡" },
      { id: "veil", name: "Veil Shard", price: 320, category: "Skin", details: "Squad skin token. Admin restocks it.", emoji: "✨" }
    ],
    messages: [{
      id: "welcome",
      name: "admin",
      role: "Support",
      admin: true,
      text: "Comms are open. Only official Mystical Essence members can send.",
      at: now
    }],
    sessions: [],
    invites: [],
    announcements: []
  };
}

function load() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    const fresh = seed();
    fs.writeFileSync(DB_PATH, JSON.stringify(fresh, null, 2));
    console.log("Created squad database. Admin login: admin / " + ADMIN_PASS);
    return fresh;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
}

let db = load();

function save() {
  const tmp = DB_PATH + ".tmp";
  const body = JSON.stringify(db, null, 2);
  fs.writeFileSync(tmp, body);
  try {
    fs.renameSync(tmp, DB_PATH);
  } catch (err) {
    fs.writeFileSync(DB_PATH, body);
    try { fs.unlinkSync(tmp); } catch (ignore) {}
  }
}

function startSession(user) {
  const now = Date.now();
  db.sessions = (db.sessions || []).filter(function (item) { return item.exp > now; });
  const token = crypto.randomBytes(24).toString("hex");
  db.sessions.push({ token: token, name: user.name, exp: now + 14 * 86400000 });
  return token;
}

function sameHash(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function send(res, code, body) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(body));
}

function actor(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  const now = Date.now();
  const session = (db.sessions || []).find(function (item) {
    return item.token === token && item.exp > now;
  });
  if (!session) return null;
  return db.users.find(function (user) {
    return user.name.toLowerCase() === session.name.toLowerCase();
  }) || null;
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    const chunks = [];
    let size = 0;
    req.on("data", function (chunk) {
      size += chunk.length;
      if (size > 400000) {
        reject(new Error("too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", function () {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch (err) { reject(err); }
    });
    req.on("error", reject);
  });
}

function serveFile(res, file) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8"
  };
  fs.readFile(file, function (err, buf) {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": types[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "no-cache"
    });
    res.end(buf);
  });
}

async function handle(req, res) {
  const url = new URL(req.url, "http://127.0.0.1");
  const pathname = url.pathname;

  if (pathname === "/" || pathname === "/index.html") return serveFile(res, path.join(ROOT, "index.html"));
  if (pathname === "/app.js") return serveFile(res, path.join(ROOT, "app.js"));
  if (!pathname.startsWith("/api/")) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const me = actor(req);
  if (req.method === "GET" && pathname === "/api/health") return send(res, 200, { ok: true });
  if (req.method === "GET" && pathname === "/api/heroes") return send(res, 200, { Announcement: Announcement });
  if (req.method === "GET" && pathname === "/api/me") {
    if (!me) return send(res, 401, { error: "Sign in first." });
    return send(res, 200, { user: pub(me) });
  }
  if (req.method === "GET" && pathname === "/api/members") {
    const members = db.users.map(pub).sort(function (a, b) { return a.at - b.at; });
    return send(res, 200, { members: me && me.admin ? members : members.filter(function (user) { return user.official; }) });
  }
  if (req.method === "GET" && pathname === "/api/products") {
    return send(res, 200, { products: db.products });
  }
  if (req.method === "GET" && pathname === "/api/messages") {
    if (!me) return send(res, 401, { error: "Sign in to read the squad comms." });
    if (!me.official) return send(res, 403, { error: "Only official squad members can read the comms." });
    const messages = db.messages.slice(-80).map(function (item) {
      const sender = db.users.find(function (user) {
        return user.name.toLowerCase() === String(item.name).toLowerCase();
      });
      return {
        id: item.id,
        name: item.name,
        nick: (sender && sender.nick) || item.nick || "",
        pic: (sender && sender.pic) || item.pic || "",
        role: item.role,
        admin: item.admin,
        text: item.text,
        at: item.at
      };
    });
    return send(res, 200, { messages: messages });
  }

  let body = {};
  if (req.method === "POST") {
    try { body = await readBody(req); }
    catch (err) { return send(res, 400, { error: "Could not read that request." }); }
  }

  if (req.method === "POST" && pathname === "/api/register") {
    const name = clean(body.name, 20);
    const password = String(body.password || "");
    const inviteCode = clean(body.invite, 20).toUpperCase();
    if (name.length < 3) return send(res, 400, { error: "Username needs at least 3 characters." });
    if (!/^[A-Za-z0-9_]+$/.test(name)) return send(res, 400, { error: "Use letters, numbers, or underscore only." });
    if (password.length < 6) return send(res, 400, { error: "Password needs at least 6 characters." });
    const invite = (db.invites || []).find(function (i) { return i.code === inviteCode && !i.usedBy; });
    if (!invite) return send(res, 400, { error: "Invalid or already used invitation code." });
    if (db.users.some(function (user) { return user.name.toLowerCase() === name.toLowerCase(); })) {
      return send(res, 409, { error: "That username is taken." });
    }
    const salt = crypto.randomBytes(16).toString("hex");
    const user = {
      name: name,
      nick: "",
      pic: "",
      gid: "",
      role: "Member",
      salt: salt,
      pw: hashPw(password, salt),
      official: false,
      admin: false,
      at: Date.now()
    };
    db.users.push(user);
    invite.usedBy = name;
    invite.usedAt = Date.now();
    const token = startSession(user);
    save();
    return send(res, 201, { token: token, user: pub(user) });
  }

  if (req.method === "POST" && pathname === "/api/login") {
    const name = clean(body.name, 20).toLowerCase();
    const password = String(body.password || "");
    const user = db.users.find(function (item) { return item.name.toLowerCase() === name; });
    if (!user || !sameHash(hashPw(password, user.salt), user.pw)) {
      return send(res, 401, { error: "Wrong username or password." });
    }
    const token = startSession(user);
    save();
    return send(res, 200, { token: token, user: pub(user) });
  }

  if (req.method === "POST" && pathname === "/api/logout") {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    db.sessions = db.sessions.filter(function (item) { return item.token !== token; });
    save();
    return send(res, 200, { ok: true });
  }

  if (req.method === "POST" && pathname === "/api/members/official") {
    if (!me || !me.admin) return send(res, 403, { error: "Only an admin can confirm squad members." });
    const name = clean(body.name, 20).toLowerCase();
    const user = db.users.find(function (item) { return item.name.toLowerCase() === name; });
    if (!user) return send(res, 404, { error: "That member does not exist." });
    if (user.admin && body.official === false) return send(res, 400, { error: "The admin stays an official member." });
    user.official = !!body.official;
    save();
    return send(res, 200, { user: pub(user) });
  }

  /* ── Profile (nickname + picture) ───────────────────────────── */
  if (req.method === "POST" && pathname === "/api/profile") {
    if (!me) return send(res, 401, { error: "Sign in first." });
    const nick = clean(body.nick, 30);
    const pic = safePic(body.pic);
    if (pic === null) return send(res, 400, { error: "Use an image link or an uploaded picture." });
    me.nick = nick;
    me.pic = pic;
    save();
    return send(res, 200, { user: pub(me) });
  }

  if (req.method === "POST" && pathname === "/api/members/profile") {
    if (!me || !me.admin) return send(res, 403, { error: "Only an admin can edit another member's profile." });
    const name = clean(body.name, 20).toLowerCase();
    const user = db.users.find(function (item) { return item.name.toLowerCase() === name; });
    if (!user) return send(res, 404, { error: "That member does not exist." });
    const nick = clean(body.nick, 30);
    const pic = safePic(body.pic);
    if (pic === null) return send(res, 400, { error: "Use an image link or an uploaded picture." });
    user.nick = nick;
    user.pic = pic;
    save();
    return send(res, 200, { user: pub(user) });
  }

  if (req.method === "POST" && pathname === "/api/products") {
    if (!me || !me.admin) return send(res, 403, { error: "Only an admin can add products." });
    const name = clean(body.name, 40);
    const details = clean(body.details, 160);
    const category = CATS.indexOf(body.category) >= 0 ? body.category : "";
    const price = String(body.price || "").replace(/\D/g, "");
    if (name.length < 2) return send(res, 400, { error: "Give the product a name." });
    if (!category) return send(res, 400, { error: "Pick a category." });
    if (!price || Number(price) <= 0) return send(res, 400, { error: "Set a diamond price." });
    const product = {
      id: crypto.randomBytes(4).toString("hex"),
      name: name,
      price: Number(price),
      category: category,
      details: details,
      image: clean(body.image || "", 500),
      emoji: EMO[category]
    };
    db.products.push(product);
    save();
    return send(res, 201, { product: product });
  }

  if (req.method === "POST" && pathname === "/api/products/delete") {
    if (!me || !me.admin) return send(res, 403, { error: "Only an admin can remove products." });
    const id = clean(body.id, 20);
    const before = db.products.length;
    db.products = db.products.filter(function (item) { return item.id !== id; });
    if (db.products.length === before) return send(res, 404, { error: "That product is already gone." });
    save();
    return send(res, 200, { ok: true });
  }

  /* ── Invite codes ───────────────────────────────────────────── */
  if (req.method === "GET" && pathname === "/api/invites") {
    if (!me || !me.admin) return send(res, 403, { error: "Admin only." });
    return send(res, 200, { invites: db.invites || [] });
  }

  if (req.method === "POST" && pathname === "/api/invites/generate") {
    if (!me || !me.admin) return send(res, 403, { error: "Admin only." });
    const label = clean(body.label || "", 30) || "Invite";
    const code = "MSE-" + crypto.randomBytes(4).toString("hex").toUpperCase();
    const inv = { code: code, label: label, createdAt: Date.now(), usedBy: null, usedAt: null };
    db.invites = db.invites || [];
    db.invites.push(inv);
    save();
    return send(res, 201, { invite: inv });
  }

  if (req.method === "POST" && pathname === "/api/invites/revoke") {
    if (!me || !me.admin) return send(res, 403, { error: "Admin only." });
    const code = clean(body.code || "", 20).toUpperCase();
    const before = (db.invites || []).length;
    db.invites = (db.invites || []).filter(function (i) { return i.code !== code; });
    if (db.invites.length === before) return send(res, 404, { error: "Code not found." });
    save();
    return send(res, 200, { ok: true });
  }

  /* ── Announcements ──────────────────────────────────────────── */
  if (req.method === "GET" && pathname === "/api/announcements") {
    return send(res, 200, { announcements: db.announcements || [] });
  }

  if (req.method === "POST" && pathname === "/api/announcements") {
    if (!me || !me.admin) return send(res, 403, { error: "Admin only." });
    const title = clean(body.title, 80);
    const annBody = clean(body.body, 500);
    if (title.length < 2) return send(res, 400, { error: "Give the announcement a title." });
    if (!annBody) return send(res, 400, { error: "Write a message." });
    const ann = {
      id: crypto.randomBytes(6).toString("hex"),
      title: title,
      body: annBody,
      by: me.name,
      at: Date.now()
    };
    db.announcements = db.announcements || [];
    db.announcements.push(ann);
    save();
    return send(res, 201, { announcement: ann });
  }

  if (req.method === "POST" && pathname === "/api/announcements/delete") {
    if (!me || !me.admin) return send(res, 403, { error: "Admin only." });
    const id = clean(body.id || "", 20);
    const before = (db.announcements || []).length;
    db.announcements = (db.announcements || []).filter(function (a) { return a.id !== id; });
    if (db.announcements.length === before) return send(res, 404, { error: "Announcement not found." });
    save();
    return send(res, 200, { ok: true });
  }

  if (req.method === "POST" && pathname === "/api/messages") {
    if (!me) return send(res, 401, { error: "Sign in first." });
    if (!me.official) return send(res, 403, { error: "Only official squad members can send messages." });
    const text = clean(body.text, 400);
    if (!text) return send(res, 400, { error: "Write a message first." });
    const message = {
      id: crypto.randomBytes(6).toString("hex"),
      name: me.name,
      nick: me.nick || "",
      pic: me.pic || "",
      role: me.role,
      admin: !!me.admin,
      text: text,
      at: Date.now()
    };
    db.messages.push(message);
    if (db.messages.length > 200) db.messages = db.messages.slice(-200);
    save();
    return send(res, 201, { message: message });
  }

  send(res, 404, { error: "No such API route." });
}

const server = http.createServer(function (req, res) {
  handle(req, res).catch(function () {
    if (!res.headersSent) send(res, 500, { error: "The squad API hit an error." });
  });
});

server.on("error", function (err) {
  if (err.code === "EADDRINUSE") {
    console.error("Port " + PORT + " is already in use.");
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, function () {
  console.log("Mystical Essence is live at http://localhost:" + PORT);
  console.log("Admin login: admin / " + ADMIN_PASS);
});
