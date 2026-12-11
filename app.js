(function () {
  var TOK = "mlbb_token_v2";
  var COLORS = ["#ff5a6a", "#ff9a3c", "#ffd166", "#c9d3e0", "#c59bff", "#7bf0c4"];
  var mode = "up";
  var me = null;
  var token = "";
  var members = [];
  var products = [];
  var messages = [];
  var heroes = [];
  var view = "hero";
  var poll = 0;
  var online = false;
  var booted = false;
  var authBusy = false;
  var sending = false;
  var chatQueue = Promise.resolve();
  try { token = localStorage.getItem(TOK) || ""; } catch (err) { token = ""; }

  function $(id) { return document.getElementById(id); }

  function color(name) {
    var n = 0;
    for (var i = 0; i < name.length; i++) n += name.charCodeAt(i);
    return COLORS[n % COLORS.length];
  }

  function toast(text) {
    var el = $("toast");
    el.textContent = text;
    el.classList.add("on");
    setTimeout(function () { el.classList.remove("on"); }, 1800);
  }

  function note(text, ok) {
    var el = $("msg");
    el.textContent = text || "";
    el.className = "msg" + (ok ? " ok" : "");
  }

  (function () {
    var colors = ["#ff5a6a", "#ffb877", "#ff8a3c", "#e6edf5"];
    var spots = [[18, 20], [48, 28], [8, 45], [82, 60], [30, 70], [90, 25], [60, 80]];
    var host = $("dots");
    spots.forEach(function (spot, i) {
      var dot = document.createElement("span");
      dot.className = "dot";
      var size = 3 + (i % 3);
      dot.style.cssText = "left:" + spot[0] + "%;top:" + spot[1] + "%;width:" + size + "px;height:" + size + "px;background:" + colors[i % 4] + ";box-shadow:0 0 10px " + colors[i % 4] + ";animation-delay:-" + (i * 1.1) + "s";
      host.appendChild(dot);
    });
  })();

  function explain(err) {
    return err && err.status ? err.message : "API offline. Run: node server.js";
  }

  function api(path, opt) {
    opt = opt || {};
    var headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    return fetch(path, {
      method: opt.method || "GET",
      headers: headers,
      body: opt.body ? JSON.stringify(opt.body) : undefined
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var error = new Error(data.error || "Request failed");
          error.status = res.status;
          throw error;
        }
        return data;
      });
    });
  }

  function show(next) {
    view = next;
    document.body.classList.toggle("is-home", next === "hero");
    document.body.classList.toggle("is-chat", next === "chat");
    ["hero", "squad", "Announcement", "about", "shop", "chat"].forEach(function (name) {
      var page = $("view-" + name);
      if (!page) return;
      var on = name === next && next !== "hero";
      page.classList.toggle("on", on);
      if (on) {
        page.classList.remove("page");
        void page.offsetWidth;
        page.classList.add("page");
      }
    });
    document.querySelectorAll("#nav a").forEach(function (link) {
      link.classList.toggle("on", link.getAttribute("data-go") === next);
    });
    if (history.replaceState) history.replaceState(null, "", "#" + next);
    window.scrollTo(0, 0);
    if (!booted) return;
    if (next === "chat") {
      loadChat();
      if (!poll) poll = setInterval(loadChat, 3000);
    } else if (poll) {
      clearInterval(poll);
      poll = 0;
    }
    if (next === "shop") loadShop();
    if (next === "Announcement") loadHeroes();
    if (next === "squad" || next === "hero") loadMembers();
  }

  document.querySelectorAll("#nav a").forEach(function (link) {
    link.onclick = function (event) {
      event.preventDefault();
      show(link.getAttribute("data-go"));
    };
  });
  document.querySelector(".brand").onclick = function (event) {
    event.preventDefault();
    show("hero");
  };
  document.querySelectorAll(".links a.soon").forEach(function (link) {
    link.onclick = function (event) {
      event.preventDefault();
      toast("Coming soon");
    };
  });

  function avatar(name, pic) {
    var el = document.createElement("div");
    el.className = "av";
    el.style.background = color(name);
    el.appendChild(document.createTextNode(name.charAt(0).toUpperCase()));
    if (pic) {
      var img = document.createElement("img");
      img.src = pic;
      img.alt = name;
      img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
      el.appendChild(img);
    }
    return el;
  }

  function nameLabel(host, member) {
    var name = document.createElement("b");
    name.appendChild(document.createTextNode(member.name));
    if (member.nick) {
      var nick = document.createElement("span");
      nick.className = "nick";
      nick.textContent = " · " + member.nick;
      name.appendChild(nick);
    }
    host.appendChild(name);
  }

  function pickImage(file) {
    if (!file) return Promise.resolve(null);
    if (!/^image\//.test(file.type || "")) {
      toast("Pick an image file.");
      return Promise.resolve(null);
    }
    return new Promise(function (resolve) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = function () { resolve(null); };
      reader.readAsDataURL(file);
    }).then(function (data) {
      if (!data) return null;
      return new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () {
          var side = Math.max(img.width, img.height) || 220;
          var scale = Math.min(1, 220 / side);
          var canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.onerror = function () { resolve(null); };
        img.src = data;
      });
    }).then(function (out) {
      if (!out) toast("Could not read that picture.");
      return out;
    });
  }

  function openProfileEditor(card, member) {
    if (card.querySelector(".prof-edit")) return;
    var box = document.createElement("div");
    box.className = "prof-edit";
    var nickIn = document.createElement("input");
    nickIn.type = "text";
    nickIn.maxLength = 30;
    nickIn.value = member.nick || "";
    nickIn.placeholder = "Nickname";
    var urlIn = document.createElement("input");
    urlIn.type = "text";
    urlIn.maxLength = 500;
    urlIn.value = member.pic && member.pic.indexOf("data:") !== 0 ? member.pic : "";
    urlIn.placeholder = "Picture URL";
    var fileIn = document.createElement("input");
    fileIn.type = "file";
    fileIn.accept = "image/*";
    var chosen = null;
    fileIn.onchange = function () {
      pickImage(fileIn.files && fileIn.files[0]).then(function (data) {
        if (data) {
          chosen = data;
          urlIn.value = "";
          toast("Picture ready. Hit Save.");
        }
      });
    };
    var save = document.createElement("button");
    save.className = "btn";
    save.type = "button";
    save.textContent = "Save";
    save.onclick = function () {
      var body = { nick: nickIn.value.trim(), pic: chosen || urlIn.value.trim() };
      var path = "/api/profile";
      if (me.admin && me.name !== member.name) {
        path = "/api/members/profile";
        body.name = member.name;
      }
      api(path, { method: "POST", body: body }).then(function () {
        toast("Profile updated");
        loadMembers();
        if (view === "chat") loadChat();
      }).catch(function (err) { toast(err.message); });
    };
    var cancel = document.createElement("button");
    cancel.className = "btn";
    cancel.type = "button";
    cancel.textContent = "Cancel";
    cancel.onclick = function () { card.removeChild(box); };
    box.appendChild(nickIn);
    box.appendChild(urlIn);
    box.appendChild(fileIn);
    box.appendChild(save);
    box.appendChild(cancel);
    card.appendChild(box);
  }

  function memberCard(member, withActs) {
    var card = document.createElement("div");
    card.className = "card";
    var text = document.createElement("div");
    nameLabel(text, member);
    var meta = document.createElement("small");
    meta.textContent = member.role + (member.gid ? " · " + member.gid : "");
    text.appendChild(name);
    text.appendChild(meta);
    var badge = document.createElement("span");
    badge.className = "badge " + (member.admin ? "adm" : member.official ? "ok" : "wait");
    badge.textContent = member.admin ? "Admin" : member.official ? "Official" : "Pending";
    text.appendChild(document.createElement("br"));
    text.appendChild(badge);
    card.appendChild(avatar(member.name, member.pic));
    card.appendChild(text);
    if (withActs && me) {
      var acts = document.createElement("div");
      acts.className = "acts";
      if (me.admin && !member.admin) {
        var button = document.createElement("button");
        button.className = "btn";
        button.type = "button";
        button.textContent = member.official ? "Revoke" : "Approve";
        button.onclick = function () { setOfficial(member, !member.official); };
        acts.appendChild(button);
      }
      if (me.admin || me.name === member.name) {
        var edit = document.createElement("button");
        edit.className = "btn";
        edit.type = "button";
        edit.textContent = "Edit";
        edit.onclick = function () { openProfileEditor(card, member); };
        acts.appendChild(edit);
      }
      if (acts.childNodes.length) card.appendChild(acts);
    }
    return card;
  }

  function paintMembers() {
    var official = members.filter(function (member) { return member.official; });
    var pending = members.filter(function (member) { return !member.official; });
    $("count").textContent = official.length;
    $("rosterCount").textContent = official.length;
    var home = $("cards");
    home.textContent = "";
    if (!official.length) {
      var empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = online ? "No official members yet." : "API offline. Run: node server.js";
      home.appendChild(empty);
    }
    official.forEach(function (member) { home.appendChild(memberCard(member, false)); });
    var roster = $("roster");
    roster.textContent = "";
    if (!official.length) {
      var none = document.createElement("div");
      none.className = "empty";
      none.textContent = "The official roster is empty.";
      roster.appendChild(none);
    }
    official.forEach(function (member) { roster.appendChild(memberCard(member, true)); });
    $("pendingWrap").classList.toggle("hide", !(me && me.admin));    var wait = $("pending");
    wait.textContent = "";
    if (!pending.length) {
      var clear = document.createElement("div");
      clear.className = "empty";
      clear.textContent = "No one is waiting.";
      wait.appendChild(clear);
    }
    pending.forEach(function (member) { wait.appendChild(memberCard(member, true)); });
    paintChatList(official);
    // show invite panel for admin
    $("inviteWrap").classList.toggle("hide", !(me && me.admin));
    if (me && me.admin) loadInvites();
  }

  function loadInvites() {
    api("/api/invites").then(function (data) {
      paintInvites(data.invites || []);
    }).catch(function () {});
  }

  function paintInvites(invites) {
    var list = $("inviteList");
    list.textContent = "";
    if (!invites.length) {
      var empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "No invite codes yet. Generate one above.";
      list.appendChild(empty);
      return;
    }
    invites.slice().reverse().forEach(function (inv) {
      var row = document.createElement("div");
      row.className = "inv-row" + (inv.usedBy ? " used" : "");
      var code = document.createElement("span");
      code.className = "inv-code";
      code.textContent = inv.code;
      var lbl = document.createElement("span");
      lbl.className = "inv-label";
      lbl.textContent = inv.label || "";
      var status = document.createElement("span");
      status.className = "inv-status " + (inv.usedBy ? "used" : "free");
      status.textContent = inv.usedBy ? "Used by " + inv.usedBy : "Available";
      var copy = document.createElement("button");
      copy.className = "inv-copy";
      copy.type = "button";
      copy.textContent = "Copy";
      copy.onclick = function () {
        navigator.clipboard && navigator.clipboard.writeText(inv.code).then(function () {
          copy.textContent = "Copied!";
          setTimeout(function () { copy.textContent = "Copy"; }, 1200);
        });
      };
      var revoke = document.createElement("button");
      revoke.className = "inv-revoke";
      revoke.type = "button";
      revoke.textContent = "Delete";
      revoke.onclick = function () {
        api("/api/invites/revoke", { method: "POST", body: { code: inv.code } })
          .then(function () { toast("Code deleted"); loadInvites(); })
          .catch(function (err) { toast(err.message); });
      };
      row.appendChild(code);
      row.appendChild(lbl);
      row.appendChild(status);
      if (!inv.usedBy) row.appendChild(copy);
      row.appendChild(revoke);
      list.appendChild(row);
    });
  }

  function paintSession() {
    $("productForm").classList.toggle("hide", !(me && me.admin));
    $("annForm").classList.toggle("hide", !(me && me.admin));
    if (!me) {
      $("me").textContent = online ? "" : "Squad API offline";
      $("signBtn").textContent = "Sign in";
      return;
    }
    var state = me.admin ? "Admin" : me.official ? "Official member" : "Waiting for approval";
    $("me").textContent = "Signed in as " + me.name + (me.nick ? " · " + me.nick : "") + " · " + state;
    $("signBtn").textContent = me.nick || me.name;
    $("productForm").classList.toggle("hide", !me.admin);
    $("annForm").classList.toggle("hide", !me.admin);
  }

  function syncMe() {
    if (!token) return Promise.resolve(false);
    var current = token;
    return api("/api/me").then(function (data) {
      if (token !== current) return false;
      var became = !!(me && !me.official && data.user.official);
      me = data.user;
      if (became) toast("You're official. The line is open.");
      return true;
    }).catch(function (err) {
      if (token !== current) return false;
      if (err && err.status === 401) {
        token = "";
        me = null;
        try { localStorage.removeItem(TOK); } catch (e) {}
        return false;
      }
      throw err;
    });
  }

  function loadMembers() {
    return syncMe().catch(function () {}).then(function () {
      return api("/api/members");
    }).then(function (data) {
      online = true;
      members = data.members || [];
      paintMembers();
      paintSession();
      if (view === "chat") paintChat();
    }).catch(function () {
      online = false;
      members = [];
      paintMembers();
      paintSession();
    });
  }

  function loadHeroes() {
    loadAnnouncements();
  }

  function loadAnnouncements() {
    var list = $("annList");
    api("/api/announcements").then(function (data) {
      paintAnnouncements(data.announcements || []);
    }).catch(function () {
      list.textContent = "";
      var empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "Could not load announcements. Is the server running?";
      list.appendChild(empty);
    });
  }

  function paintAnnouncements(anns) {
    var list = $("annList");
    list.textContent = "";
    $("annForm").classList.toggle("hide", !(me && me.admin));
    if (!anns.length) {
      var empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = me && me.admin ? "No announcements yet. Post one above." : "No announcements yet.";
      list.appendChild(empty);
      return;
    }
    anns.slice().reverse().forEach(function (ann) {
      var card = document.createElement("div");
      card.className = "ann-card";
      var meta = document.createElement("div");
      meta.className = "ann-meta";
      meta.textContent = "✦ " + new Date(ann.at).toLocaleDateString("en-US", { year:"numeric", month:"short", day:"numeric" });
      var title = document.createElement("h4");
      title.textContent = ann.title;
      var body = document.createElement("p");
      body.textContent = ann.body;
      card.appendChild(meta);
      card.appendChild(title);
      card.appendChild(body);
      if (me && me.admin) {
        var del = document.createElement("button");
        del.className = "ann-del";
        del.type = "button";
        del.textContent = "Delete";
        del.onclick = function () {
          api("/api/announcements/delete", { method: "POST", body: { id: ann.id } })
            .then(function () { toast("Announcement deleted"); loadAnnouncements(); })
            .catch(function (err) { toast(err.message); });
        };
        card.appendChild(del);
      }
      list.appendChild(card);
    });
  }

  function loadShop() {
    return api("/api/products").then(function (data) {
      products = data.products || [];
      paintShop();
    }).catch(function () {
      products = [];
      var grid = $("shop");
      grid.textContent = "";
      var empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "Shop needs the API. Run: node server.js";
      grid.appendChild(empty);
    });
  }

  function paintShop() {
    var grid = $("shop");
    grid.textContent = "";
    if (!products.length) {
      var empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = me && me.admin ? "The shelf is empty. Add the first product." : "Nothing on the shelf yet.";
      grid.appendChild(empty);
    }
    products.forEach(function (product) {
      var card = document.createElement("article");
      card.className = "pcard";
      // product image
      if (product.image) {
        var imgWrap = document.createElement("div");
        imgWrap.className = "pcard-img-wrap";
        var img = document.createElement("img");
        img.className = "pcard-img";
        img.src = product.image;
        img.alt = product.name;
        img.onerror = function () { imgWrap.style.display = "none"; };
        imgWrap.appendChild(img);
        card.appendChild(imgWrap);
      }
      var top = document.createElement("div");
      top.className = "top";
      var emo = document.createElement("div");
      emo.className = "emo";
      emo.textContent = product.emoji || "✦";
      top.appendChild(emo);
      if (me && me.admin) {
        var remove = document.createElement("button");
        remove.className = "btn";
        remove.type = "button";
        remove.textContent = "Remove";
        remove.onclick = function () { deleteProduct(product.id); };
        top.appendChild(remove);
      }
      var chip = document.createElement("div");
      chip.className = "rolechip";
      chip.textContent = product.category;
      var name = document.createElement("b");
      name.textContent = product.name;
      var details = document.createElement("small");
      details.textContent = product.details || "Squad catalog item.";
      var price = document.createElement("div");
      price.className = "price";
      price.textContent = product.price + " ◆";
      card.appendChild(top);
      card.appendChild(chip);
      card.appendChild(name);
      card.appendChild(details);
      card.appendChild(price);
      grid.appendChild(card);
    });
  }

  function paintChatList(official) {
    var list = $("chatList");
    list.textContent = "";
    if (!official.length) {
      var empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = "No official members.";
      list.appendChild(empty);
      return;
    }
    official.forEach(function (member) {
      var row = document.createElement("div");
      row.className = "mate";
      var text = document.createElement("div");
      nameLabel(text, member);
      var meta = document.createElement("small");
      meta.textContent = member.admin ? "Admin" : member.role;
      text.appendChild(meta);
      row.appendChild(avatar(member.name, member.pic));
      row.appendChild(text);
      list.appendChild(row);
    });
  }

  function clock(at) {
    var date = new Date(at);
    var h = date.getHours();
    var m = date.getMinutes();
    return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m;
  }

  function chatAllowed() {
    return !!(online && me && me.official);
  }

  function paintChat() {
    var allowed = chatAllowed();
    $("chatSide").classList.toggle("hide", !allowed);
    var log = $("chatLog");
    var near = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    log.textContent = "";
    if (allowed) messages.forEach(function (message) {
      var mine = me && message.name === me.name;
      var row = document.createElement("div");
      row.className = "bubble" + (mine ? " me" : "");
      var body = document.createElement("div");
      body.className = "body";
      var who = document.createElement("div");
      who.className = "who";
      who.textContent = message.name +
        (message.nick ? " · " + message.nick : "") +
        " · " + (message.admin ? "Admin" : message.role);
      var text = document.createElement("div");
      text.className = "txt";
      text.textContent = message.text;
      var time = document.createElement("time");
      time.textContent = clock(message.at);
      body.appendChild(who);
      body.appendChild(text);
      body.appendChild(time);
      row.appendChild(avatar(message.name, message.pic));
      row.appendChild(body);
      log.appendChild(row);
    });
    if (near) log.scrollTop = log.scrollHeight;
    if (!messages.length && allowed) {
      var empty = document.createElement("div");
      empty.className = "empty";
      empty.textContent = online ? "No messages yet. The first official member can open the line." : "Messages load when the API is online.";
      log.appendChild(empty);
    }
    var canSend = allowed;
    $("chatForm").classList.toggle("hide", !canSend);
    $("chatLock").classList.toggle("hide", canSend);
    var lock = $("chatLock");
    lock.textContent = "";
    if (!online) {
      lock.appendChild(lockLine("API offline.", "Start it with node server.js, then refresh."));
      $("chatHint").textContent = "API offline";
    } else if (!me) {
      lock.appendChild(lockLine("Members only.", "The squad line is hidden. Sign in with an approved official account to read the chat."));
      $("chatHint").textContent = "Members only";
    } else if (!me.official) {
      lock.appendChild(lockLine("Waiting on an admin.", me.name + " is registered, but the squad line stays hidden until an admin marks you official."));
      $("chatHint").textContent = "Pending approval";
    } else {
      $("chatHint").textContent = me.admin ? "Admin line" : "Official line";
    }
  }

  function lockLine(title, detail) {
    var wrap = document.createElement("span");
    var strong = document.createElement("b");
    strong.textContent = title;
    wrap.appendChild(strong);
    wrap.appendChild(document.createElement("br"));
    wrap.appendChild(document.createTextNode(detail));
    return wrap;
  }

  function pullChat() {
    return syncMe().catch(function () {}).then(function () {
      if (!(me && me.official)) {
        messages = [];
        return api("/api/members").then(function (data) {
          online = true;
          members = data.members || [];
          paintSession();
          paintChat();
        }).catch(function () {
          online = false;
          paintSession();
          paintChat();
        });
      }
      return Promise.all([api("/api/messages"), api("/api/members")]);
    }).then(function (parts) {
      if (!parts) return;
      online = true;
      messages = parts[0].messages || [];
      members = parts[1].members || [];
      paintSession();
      paintChatList(members.filter(function (member) { return member.official; }));
      paintChat();
    }).catch(function () {
      online = false;
      paintSession();
      paintChat();
    });
  }

  function loadChat() {
    var run = chatQueue.then(pullChat, pullChat);
    chatQueue = run.then(function () {}, function () {});
    return run;
  }

  function setOfficial(member, official) {
    api("/api/members/official", { method: "POST", body: { name: member.name, official: official } })
      .then(function () {
        toast(official ? member.name + " is official" : member.name + " was revoked");
        return loadMembers();
      })
      .catch(function (err) { toast(err.message); });
  }

  function deleteProduct(id) {
    api("/api/products/delete", { method: "POST", body: { id: id } })
      .then(function () { toast("Product removed"); return loadShop(); })
      .catch(function (err) { toast(err.message); });
  }

  $("genInvite").onclick = function () {
    var label = $("inviteLabel").value.trim();
    api("/api/invites/generate", { method: "POST", body: { label: label } })
      .then(function (data) {
        $("inviteLabel").value = "";
        toast("Code: " + data.invite.code);
        loadInvites();
      })
      .catch(function (err) { toast(err.message); });
  };

  $("productForm").onsubmit = function (event) {
    event.preventDefault();
    api("/api/products", {
      method: "POST",
      body: {
        name: $("pn").value,
        price: $("pp").value,
        category: $("pc").value,
        details: $("pd").value,
        image: $("pimg").value.trim()
      }
    }).then(function () {
      $("productForm").reset();
      toast("Product added");
      return loadShop();
    }).catch(function (err) { toast(err.message); });
  };

  $("annForm").onsubmit = function (event) {
    event.preventDefault();
    api("/api/announcements", {
      method: "POST",
      body: { title: $("annTitle").value.trim(), body: $("annBody").value.trim() }
    }).then(function () {
      $("annForm").reset();
      toast("Announcement posted");
      loadAnnouncements();
    }).catch(function (err) { toast(err.message); });
  };

  $("chatForm").onsubmit = function (event) {
    event.preventDefault();
    var text = $("chatText").value.trim();
    if (!text || sending) return;
    sending = true;
    $("chatText").value = "";
    api("/api/messages", { method: "POST", body: { text: text } })
      .then(function () { return loadChat(); })
      .catch(function (err) {
        if (!$("chatText").value) $("chatText").value = text;
        toast(explain(err));
      })
      .then(function () { sending = false; });
  };

  var profilePick = null;
  $("pnFile").onchange = function () {
    pickImage($("pnFile").files && $("pnFile").files[0]).then(function (data) {
      if (data) {
        profilePick = data;
        $("pnPic").value = "";
        note("Picture ready. Hit Save profile.", true);
      }
    });
  };
  $("pnSave").onclick = function () {
    api("/api/profile", {
      method: "POST",
      body: { nick: $("pnNick").value.trim(), pic: profilePick || $("pnPic").value.trim() }
    }).then(function (data) {
      me = data.user || me;
      profilePick = null;
      note("Profile saved.", true);
      loadMembers();
      if (view === "chat") loadChat();
    }).catch(function (err) { note(err.message); });
  };

  function ddOpen() {}
  function setMode(next) {
    mode = next;
    note("");
    $("tUp").className = next === "up" ? "on" : "";
    $("tIn").className = next === "in" ? "on" : "";
    $("fUp").className = next === "up" ? "" : "hide";
    $("fIn").className = next === "in" ? "" : "hide";
    $("go").textContent = next === "up" ? "Create" : "Sign in";
    $("tabs").classList.toggle("in", next === "in");
    var pane = $(next === "up" ? "fUp" : "fIn");
    pane.classList.remove("slide");
    void pane.offsetWidth;
    pane.classList.add("slide");
  }
  function openModal(next) {
    $("modal").classList.add("on");
    var signed = !!me;
    $("tabs").className = signed ? "tabs hide" : "tabs";
    $("outRow").className = signed ? "row" : "row hide";
    $("go").className = signed ? "btn main hide" : "btn main";
    $("profBox").className = signed ? "" : "hide";
    if (signed) {
      $("fUp").className = "hide";
      $("fIn").className = "hide";
      var state = me.admin ? "You are the admin." : me.official ? "You are an official member." : "You are registered. An admin still has to mark you official before chat opens.";
      note("Signed in as " + me.name + (me.nick ? " · " + me.nick : "") + ". " + state, true);
      $("pnNick").value = me.nick || "";
      $("pnPic").value = me.pic && me.pic.indexOf("data:") !== 0 ? me.pic : "";
      profilePick = null;
    } else setMode(next);
  }
  function closeModal() {
    $("modal").classList.remove("on");
  }

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    closeModal();
  });
  $("signBtn").onclick = function () { openModal("in"); };
  $("cancel").onclick = closeModal;
  $("modal").onclick = function (event) { if (event.target === this) closeModal(); };
  $("tUp").onclick = function () { setMode("up"); };
  $("tIn").onclick = function () { setMode("in"); };
  $("out").onclick = function () {
    var old = token;
    token = "";
    me = null;
    try { localStorage.removeItem(TOK); } catch (err) {}
    paintSession();
    closeModal();
    if (view === "shop") paintShop();
    if (view === "chat") paintChat();
    loadMembers();
    if (old) {
      fetch("/api/logout", { method: "POST", headers: { Authorization: "Bearer " + old } }).catch(function () {});
    }
  };
  $("go").onclick = function () {
    if (authBusy) return;
    authBusy = true;
    var finish = function () { authBusy = false; };
    if (mode === "up") {
      api("/api/register", {
        method: "POST",
        body: { name: $("u1").value.trim(), password: $("p1").value, invite: $("inv").value.trim() }
      }).then(function (data) {
        token = data.token;
        me = data.user;
        try { localStorage.setItem(TOK, token); } catch (err) {}
        paintSession();
        loadMembers();
        if (view === "chat") loadChat();
        note("Account created. Welcome, " + me.name + ". Chat opens after an admin approves you.", true);
        setTimeout(closeModal, 1100);
      }).catch(function (err) { note(explain(err)); }).then(finish);
      return;
    }
    api("/api/login", {
      method: "POST",
      body: { name: $("u2").value.trim(), password: $("p2").value }
    }).then(function (data) {
      token = data.token;
      me = data.user;
      try { localStorage.setItem(TOK, token); } catch (err) {}
      paintSession();
      loadMembers();
      if (view === "shop") paintShop();
      if (view === "chat") loadChat();
      closeModal();
    }).catch(function (err) { note(explain(err)); }).then(finish);
  };

  function boot() {
    var start = token
      ? syncMe().then(function () { online = true; }).catch(function () { online = false; })
      : api("/api/health").then(function () { online = true; }).catch(function () { online = false; });
    start.then(function () {
      booted = true;
      paintSession();
      show(view);
    });
  }

  var pages = ["hero", "squad", "Announcement", "about", "shop", "chat"];
  var hash = (location.hash || "").replace("#", "");
  show(pages.indexOf(hash) >= 0 ? hash : "hero");
  boot();
})();
