(() => {
  "use strict";

  mapboxgl.accessToken =
    "pk.eyJ1IjoiY2lnYXJzb2NpYWwiLCJhIjoiY21ianl5bHd1MGxicTJqcHdhb3dpZ3ZwNCJ9.ijIrVkm0sLmv9xApK1zxBw";

  const SHOPS_URLS = ["/shops/shops.json", "/data/shops/shops.json"];
  const DEFAULT_CENTER = [-79.97, 40.41];
  const DEFAULT_ZOOM = 9.2;
  const USA_BOUNDS = [[-125, 24], [-66.5, 49.5]];
  const DEFAULT_SHOP_ICON = "/uxui/darkmode/darkmodeshops.png";
  const CUSTOM_LISTS_KEY = "cigaros.customShopLists.v1";
  let selectedList = "";
  const FAVORITES_KEY = "cigaros.favoriteShops";
  const PERSONAL_MAP_KEY = "cigaros.mapPersonalLists.v1";
  const BUILTIN_MAP_LISTS = ["Bucket list","Visited"];
  const AMENITY_FILTERS = [["alcohol","Serves Alcohol"],["byob","BYOB"],["noAlcohol","Alcohol prohibited"],["tvs","TVs"],["food","Serves food"],["outdoorSeating","Outdoor seating"],["indoorSeating","Indoor seating"],["liveMusic","Live music"],["nflSundayTicket","NFL Sunday Ticket"]];
  const AMENITY_ICONS={alcohol:"alcohol",byob:"byob",noAlcohol:"alcohol",tvs:"tv",food:"food",outdoorSeating:"outdoorseating",indoorSeating:"indoorseating",liveMusic:"livemusic",nflSundayTicket:"nflsundayticket"};
  const BRAND_ICONS={"ACID":"acid","Aladino":"aladino","Alec Bradley":"alecbradley","Cohiba":"cohiba","Davidoff":"davidoff","Padrón":"padron","Plasencia":"plasencia","Rocky Patel":"rockypatel"};
  const BRAND_FILTERS = ["Davidoff"];
  let chosenAmenities = new Set(), chosenBrands = new Set();
  function personalList(name) {try {const v=JSON.parse(localStorage.getItem(PERSONAL_MAP_KEY)||"{}");return Array.isArray(v[name])?v[name]:[];}catch{return [];}}
  function togglePersonal(name,key){try {const v=JSON.parse(localStorage.getItem(PERSONAL_MAP_KEY)||"{}");const a=personalList(name);v[name]=a.includes(key)?a.filter(x=>x!==key):[...a,key];localStorage.setItem(PERSONAL_MAP_KEY,JSON.stringify(v));refreshMapFilter();renderResults();return true;}catch{return false;}}
  function matchesAmenities(shop){return [...chosenAmenities].every(k=>isTruthy(shop.features?.[k]));}
  // Same-address aliases remain in the master, but the dealer filter shows one venue.
  const DAVIDOFF_ALIASES = new Set(["clubmacanudo","clubhumidor","emersonscigaratmakerscraft"]);
  function matchesBrands(shop){return [...chosenBrands].every(k=>k==="Davidoff"&&isTruthy(shop.features?.davidoff)&&!DAVIDOFF_ALIASES.has(shop.slug));}


  const $ = (sel) => document.querySelector(sel);

  let map;
  let shops = [];
  let directory = [];
  let listOpen = false;
  let viewportListOpen = false;
  let clusterEventsWired = false;
  let currentTheme = "light";
  // Permanently closed location identities (verified audit, 2026-12-09).
  // Match address and ZIP as well as slug so a later relocation is not hidden.
  const closedMapIdentity = shop => [shop.slug, shop.address1, shop.zip]
    .map(value => String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "")).join("|");
  const CLOSED_MAP_LOCATIONS = new Set([
    "capitol|919ecolfaxave|80218",
    "thompsoncigarco|5401hangarcourt|33634",
    "cigarjazz|2820peachtreeindustrialblvdstej|30097",
    "cigaryinc|139skokieblvd|60091",
    "michaelscigarbar|1exhangest|01608",
    "vitola121|121mainstreet|21401",
    "davidoffgenevadowntown|225libertystreet|10281",
    "natsherman|12e42ndstreet|100176901",
    "mthoodcigarco|37333us26|97055",
    "blendbardavidoffcigarsnashvilletennessee37219|508churchst|37219",
    "churchillsfinecigarsv|640smillavenue|85281",
    "churchillsfinecigarsv|640smillave117|85281",
    "cigarboxberwick|131frontstreet|18603",
    "cigarboxberwick|131wfrontst|18603",
    "warfightertobacco|625madisonstreet|68317",
    "michaelscigarbar|1exchangest|01608"
  ]);
  const PITTSBURGH = new Set(["cigarsinternationalbridgeville","smokecigarshopandlounge","smokestack","cigarvaultoakdale","bloomcigarcompany","burnrockypatelpittsburgh","cigarro","jernigans","leafandbeanstripdistrict","oldalleghenysmokeshop","justthetip","trialanderrorcigarlounge","tobaccolore","kapnospremiumcigars","leaninghousefinecigars","dirtydogcigarshoppe","puffsnstuff","superiorsmokeshoppes","superiorsmokeshoppeshomestead","napaprimechophouseandcigarbar","theblindfox","litcigarloungepittsburgh","1930cigarbar","smokinbrews","cigarbaratthelotedgewater","sassyashcigar","noblemencigar","nelsonloguastoirwin","nelsonloguastogreensburg","thedrawingroom","clubleafandbeanwashington","clubleafandbeancranberry","leafandbeanmcmurray","elfumador","veronanews","cigarfathers","smokerfriendlypennhills"]);
  const isPittsburgh = shop => PITTSBURGH.has(shopKey(shop));
  const isTAA = shop => isTruthy(shop.features?.taa || shop.TAA || shop.amenities?.taa);
  const hasCoords = shop => Number.isFinite(shop._lat) && Number.isFinite(shop._lng) && Math.abs(shop._lat) <= 90 && Math.abs(shop._lng) <= 180 && !(shop._lat === 0 && shop._lng === 0);
  const matchesFilter = shop => matchesAmenities(shop)&&matchesBrands(shop)&&(currentFilter === "taa" ? isTAA(shop) : currentFilter === "pittsburgh" ? isPittsburgh(shop) : currentFilter === "favorites" ? isFavorite(shop) : currentFilter==="bucket" ? personalList("Bucket list").includes(shopKey(shop)) : currentFilter==="visited" ? personalList("Visited").includes(shopKey(shop)) : currentFilter === "lists" ? (getLists().find(l=>l.name===selectedList)?.shops || []).includes(shopKey(shop)) : true);
  const mappedSelection = () => shops.filter(matchesFilter);
  let markers = new Map();
  let mapReady = false;
  let activeMarkerEl = null;
  let userMarker = null;
  const requestedView = new URLSearchParams(location.search).get("view");
  const initialShopView = ["favorites","bucket","taa"].includes(requestedView) ? requestedView : null;
  let currentFilter = "shops";
  let openingPittsburgh = true;
  let dragStartY = null;
  let dragStartTime = 0;

  function clean(v) {
    return String(v ?? "").trim();
  }

  function keyify(s) {
    return clean(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
  }

  function isTruthy(v) {
    if (v === true) return true;
    if (v === false || v == null) return false;
    const s = String(v).trim().toLowerCase();
    return ["1", "true", "yes", "y", "x"].includes(s);
  }

  function num(v) {
    const raw = String(v ?? "").trim();
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  function getLat(shop) {
    return num(shop.lat) ?? num(shop.latitude) ?? num(shop.Latitude) ?? num(shop.LAT) ?? num(shop.coords?.lat) ?? num(shop.coordinates?.lat);
  }

  function getLng(shop) {
    return num(shop.lng) ?? num(shop.lon) ?? num(shop.longitude) ?? num(shop.Longitude) ?? num(shop.LNG) ?? num(shop.coords?.lng) ?? num(shop.coords?.lon) ?? num(shop.coordinates?.lng) ?? num(shop.coordinates?.lon);
  }

  function stateAbbr(state) {
    const raw = clean(state);
    const key = raw.replace(/\s+/g, "");
    const map = {
      Alabama:"AL", Alaska:"AK", Arizona:"AZ", Arkansas:"AR", California:"CA",
      Colorado:"CO", Connecticut:"CT", Delaware:"DE", Florida:"FL", Georgia:"GA",
      Hawaii:"HI", Idaho:"ID", Illinois:"IL", Indiana:"IN", Iowa:"IA",
      Kansas:"KS", Kentucky:"KY", Louisiana:"LA", Maine:"ME", Maryland:"MD",
      Massachusetts:"MA", Michigan:"MI", Minnesota:"MN", Mississippi:"MS", Missouri:"MO",
      Montana:"MT", Nebraska:"NE", Nevada:"NV", NewHampshire:"NH", NewJersey:"NJ",
      NewMexico:"NM", NewYork:"NY", NorthCarolina:"NC", NorthDakota:"ND", Ohio:"OH",
      Oklahoma:"OK", Oregon:"OR", Pennsylvania:"PA", RhodeIsland:"RI", SouthCarolina:"SC",
      SouthDakota:"SD", Tennessee:"TN", Texas:"TX", Utah:"UT", Vermont:"VT",
      Virginia:"VA", Washington:"WA", WestVirginia:"WV", Wisconsin:"WI", Wyoming:"WY"
    };
    return map[key] || raw;
  }

  function shopName(shop) {
    return clean(shop.name || shop.Shop || shop.shop || "Shop");
  }

  function shopCityState(shop) {
    const city = clean(shop.city || shop.City);
    const state = stateAbbr(shop.state || shop.ST || shop.State);
    return [city, state].filter(Boolean).join(", ");
  }

  function shopAddress(shop) {
    return clean(shop.address || shop.Address || shop.address1 || shop.Address1);
  }

  function splitAddressLine(address) {
    const s = clean(address);
    if (!s) return [];

    const suiteMatch = s.match(/\s+(Suite|Ste|Unit|Apt|#)\s+/i);
    if (suiteMatch) {
      const i = suiteMatch.index;
      return [s.slice(0, i).trim(), s.slice(i).trim()].filter(Boolean);
    }

    return [s];
  }

  function fullShopAddress(shop) {
    const address = shopAddress(shop);
    const city = clean(shop.city || shop.City);
    const state = stateAbbr(shop.state || shop.ST || shop.State);
    const zip = clean(shop.zip || shop.Zip || shop.ZIP);
    const cityLine = [city, [state, zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
    return [address, cityLine].filter(Boolean).join("\n");
  }

  function addressDisplayHtml(shop) {
    const addressLines = splitAddressLine(shopAddress(shop));
    const city = clean(shop.city || shop.City);
    const state = stateAbbr(shop.state || shop.ST || shop.State);
    const zip = clean(shop.zip || shop.Zip || shop.ZIP);
    const cityLine = [city, [state, zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");

    return [...addressLines, cityLine]
      .filter(Boolean)
      .map((line) => `<span class="map-address-line">${escapeHtml(line)}</span>`)
      .join("");
  }

  function shopPhone(shop) {
    return clean(shop.phone || shop.Phone || shop.Cell);
  }

  function shopWebsite(shop) {
    return clean(shop.website || shop.Website);
  }

  function shopClass(shop) {
    return clean(shop.shopClass || shop.ShopClass || shop.class || shop.Class || shop.level || shop.Level || shop.type || shop.Type);
  }

  function shopKey(shop) {
    return keyify(shop.slug || shop.Slug || shop.slug_id || shop.logoKey || shopName(shop));
  }

  function logoKeys(shop) {
    return [shop.logoKey, shop.slug, shop.Slug, shop.slug_id, shop.name, shop.Shop, shop.shop]
      .map(clean)
      .filter(Boolean)
      .flatMap((k) => [k, keyify(k), k.toLowerCase()])
      .filter(Boolean)
      .filter((v, i, arr) => arr.indexOf(v) === i);
  }

  function getFavorites() {
    try {
      return JSON.parse(localStorage.getItem(FAVORITES_KEY) || "[]");
    } catch {
      return [];
    }
  }

  function setFavorites(list) {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(list));
  }

  function isFavorite(shop) {
    const favs = getFavorites();
    const key = shopKey(shop);
    const legacy = keyify(shop.logoKey);
    return favs.includes(key) || (legacy && legacy !== key && favs.includes(legacy) && directory.filter(s => keyify(s.logoKey) === legacy).length === 1);
  }

  function toggleFavorite(shop) {
    const key = shopKey(shop);
    const favs = getFavorites();
    const legacy = keyify(shop.logoKey);
    const uniqueLegacy = legacy && directory.filter(s => keyify(s.logoKey) === legacy).length === 1;
    const without = favs.filter(x => x !== key && !(uniqueLegacy && x === legacy));
    const next = isFavorite(shop) ? without : [...without, key];
    setFavorites(next);
    const btn = $("#cardFavBtn");
    if (btn) {
      btn.classList.toggle("active",isFavorite(shop));
      btn.setAttribute("aria-label",isFavorite(shop) ? "Remove favorite" : "Add favorite");
    }
    refreshMapFilter();
    renderResults();
  }

  function setLogoWithFallback(img, shop) {
    if (!img) return;

    const candidates = [];
    logoKeys(shop).forEach((k) => {
      candidates.push(`/img/icons/shops/${encodeURIComponent(k)}.svg`);
      candidates.push(`/img/icons/shops/${encodeURIComponent(k)}.png`);
      candidates.push(`/img/icons/shops/${encodeURIComponent(k.toLowerCase())}.svg`);
      candidates.push(`/img/icons/shops/${encodeURIComponent(k.toLowerCase())}.png`);
    });

    candidates.push(DEFAULT_SHOP_ICON);

    let index = 0;
    img.onerror = () => {
      index += 1;
      if (index >= candidates.length) { img.onerror = null; return; }
      img.src = candidates[index];
    };

    img.src = candidates[0] || DEFAULT_SHOP_ICON;
  }

  function normalizeHours(shop) {
    const h = shop.hours && typeof shop.hours === "object" ? shop.hours : {};
    return {
      sun: clean(h.sun || h.Sunday || shop.sun || shop.Sunday),
      mon: clean(h.mon || h.Monday || shop.mon || shop.Monday),
      tue: clean(h.tue || h.Tuesday || shop.tue || shop.Tuesday),
      wed: clean(h.wed || h.Wednesday || shop.wed || shop.Wednesday),
      thu: clean(h.thu || h.Thursday || shop.thu || shop.Thursday),
      fri: clean(h.fri || h.Friday || shop.fri || shop.Friday),
      sat: clean(h.sat || h.Saturday || shop.sat || shop.Saturday)
    };
  }

  function parseTime(str) {
    if (/^(?:12\s*)?noon$/i.test(clean(str))) return 720;
    if (/^(?:12\s*)?midnight$/i.test(clean(str))) return 0;
    const m = clean(str).match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
    if (!m) return null;

    let h = Number(m[1]);
    const min = Number(m[2] || 0);
    const ap = m[3].toUpperCase();

    if (ap === "PM" && h !== 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;

    return h * 60 + min;
  }

  function getDayKey(offset = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return ["sun", "mon", "tue", "wed", "thu", "fri", "sat"][d.getDay()];
  }

  function computeStatus(shop) {
    const hours = normalizeHours(shop);
    const state = stateAbbr(shop.state || shop.ST || shop.State);
    const zones = {PA:"America/New_York",NY:"America/New_York",NJ:"America/New_York",CT:"America/New_York",MA:"America/New_York",RI:"America/New_York",VT:"America/New_York",NH:"America/New_York",ME:"America/New_York",VA:"America/New_York",NC:"America/New_York",SC:"America/New_York",GA:"America/New_York",MD:"America/New_York",DE:"America/New_York",OH:"America/New_York",WV:"America/New_York",AL:"America/Chicago",AR:"America/Chicago",IL:"America/Chicago",IA:"America/Chicago",LA:"America/Chicago",MN:"America/Chicago",MS:"America/Chicago",MO:"America/Chicago",OK:"America/Chicago",WI:"America/Chicago",CO:"America/Denver",UT:"America/Denver",WY:"America/Denver",MT:"America/Denver",NM:"America/Denver",WA:"America/Los_Angeles",CA:"America/Los_Angeles",NV:"America/Los_Angeles",HI:"Pacific/Honolulu"};
    const zone = clean(shop.timezone || shop.timeZone) || (["USA","US","United States"].includes(clean(shop.country)) ? zones[state] : "");
    if (!zone) return null;
    let local;
    try { local = new Intl.DateTimeFormat("en-US",{timeZone:zone,weekday:"short",hour:"numeric",minute:"numeric",hourCycle:"h23"}).formatToParts(new Date()); } catch { return null; }
    const fields = Object.fromEntries(local.map(p=>[p.type,p.value]));
    const nowMin = Number(fields.hour)*60+Number(fields.minute);
    const days=["sun","mon","tue","wed","thu","fri","sat"];
    const index=days.indexOf(fields.weekday.toLowerCase());
    if(index<0 || !Number.isFinite(nowMin))return null;
    const todayKey=days[index], previousKey=days[(index+6)%7];

    function readRange(value) {
      const str = clean(value);
      const parts = str.split(/[-–—]/).map(s => s.trim());
      if (parts.length !== 2) return null;
      // Listings often omit the first AM/PM when both times share it.
      const suffix = parts[1].match(/(AM|PM)\s*$/i)?.[1];
      if (suffix && /^\d{1,2}(?::\d{2})?$/.test(parts[0])) parts[0] += " " + suffix;
      const start = parseTime(parts[0]), end = parseTime(parts[1]);
      if (start == null || end == null || start === end) return null;
      return {start, end:end < start ? end + 1440 : end, startLabel:formatClock(start), endLabel:formatClock(end)};
    }
    for (const check of [{day:todayKey, offset:0},{day:previousKey, offset:-1440}]) {
      const r = readRange(hours[check.day]);
      if (!r) continue;
      const end = r.end + check.offset;
      if (nowMin >= r.start + check.offset && nowMin < end) {
        const when = end >= 1440 ? " tomorrow" : (end >= 18*60 ? " tonight" : " today");
        return {open:true,label:"Open",detail:"Closes "+r.endLabel,summary:"Open now. Closes at "+r.endLabel+when+"."};
      }
    }
    const today = clean(hours[todayKey]), range = readRange(today);
    if (!range && !/^closed$/i.test(today)) return null;
    if (range && nowMin < range.start) {
      return {open:false,label:"Closed",detail:"Opens "+range.startLabel,summary:"Closed now. Opens at "+range.startLabel+" today."};
    }
    const names = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
    for (let offset=1; offset<=7; offset++) {
      const day=(index+offset)%7, value=clean(hours[days[day]]), next=readRange(value);
      if (next) return {open:false,label:"Closed",detail:"Opens "+next.startLabel,summary:"Closed now. Opens "+(offset===1?"tomorrow":names[day])+" at "+next.startLabel+"."};
      if (!/^closed$/i.test(value)) break; // Unknown intervening hours cannot be treated as closed.
    }
    return {open:false,label:"Closed",detail:"Closed now",summary:"Closed now."};
  }

  function formatClock(minutes) {
    const hour=Math.floor(minutes/60)%24, rest=minutes%60;
    return (hour%12||12)+(rest?":"+String(rest).padStart(2,"0"):"")+" "+(hour<12?"AM":"PM");
  }

  function todayHoursLabel(shop) {
    const h = normalizeHours(shop);
    return clean(h[getDayKey(0)]) || "Hours unavailable";
  }

  function allHoursHtml(shop) {
    const h = normalizeHours(shop);
    const days = [
      ["Monday", h.mon],
      ["Tuesday", h.tue],
      ["Wednesday", h.wed],
      ["Thursday", h.thu],
      ["Friday", h.fri],
      ["Saturday", h.sat],
      ["Sunday", h.sun]
    ].filter(([, v]) => clean(v));

    if (!days.length) return "";

    return `
      <div class="map-hours-all" hidden>
        ${days.map(([day, val]) => `
          <div class="map-hours-row">
            <div class="map-hours-day">${escapeHtml(day)}</div>
            <div>${escapeHtml(val)}</div>
          </div>
        `).join("")}
      </div>
    `;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&":"&amp;",
      "<":"&lt;",
      ">":"&gt;",
      '"':"&quot;",
      "'":"&#39;"
    }[c]));
  }

  function featureIconPath(slug) {
    return `/img/icons/${slug==="alcoholprohibited"?"alcohol":slug}.svg`;
  }

  function getAmenityItems(shop) {
    const f = shop.features || shop.Features || shop.amenities || {};
    return [
      ["indoorseating", "Indoor Seating", f.indoorSeating || f.indoor],
      ["outdoorseating", "Outdoor Seating", f.outdoorSeating || f.outdoor],
      ["tv", "TVs", f.tvs],
      ["food", "Food", f.food],
      ["alcohol", "Serves Alcohol", f.alcohol],
      ["alcoholprohibited", "Alcohol prohibited", f.noAlcohol],
      ["byob", "BYOB", f.byob],
      ["livemusic", "Live Music", f.liveMusic || f.livemusic],
      ["nflsundayticket", "NFL Sunday Ticket", f.nflSundayTicket],
      ["quiet", "Quiet Space", f.quietSpace || f.quiet],
      ["taa", "TAA", f.taa]
    ].filter(([, , ok]) => isTruthy(ok));
  }

  function ensureMetaRow(city, status, favBtn) {
    if (!city || !status || !favBtn) return;

    const info = city.closest(".map-card-info");
    if (!info) return;

    let meta = info.querySelector(".map-card-meta");
    if (!meta) {
      meta = document.createElement("div");
      meta.className = "map-card-meta";
      info.appendChild(meta);
    }

    meta.appendChild(city);
    meta.appendChild(status);
    const actions = document.createElement("span");
    actions.className = "map-card-meta-actions";
    actions.append(favBtn,$("#cardBucketBtn"),$("#cardListAdd"));
    meta.querySelector(".map-card-meta-actions")?.remove();
    meta.append(actions);
  }

  function updateBucketButton(shop) {
    const btn=$("#cardBucketBtn"); if(!btn)return;
    const selected=personalList("Bucket list").includes(shopKey(shop));
    btn.classList.toggle("active",selected);btn.setAttribute("aria-pressed",String(selected));btn.setAttribute("aria-label",selected?"Remove from bucket list":"Add to bucket list");
  }

  function showFeatureOverlay(label) {
    const existing = document.querySelector(".feature-tooltip-overlay");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.className = "feature-tooltip-overlay";
    overlay.innerHTML = `<div class="feature-tooltip-text">${escapeHtml(label)}</div>`;

    overlay.addEventListener("click", () => overlay.remove());
    document.body.appendChild(overlay);

    setTimeout(() => {
      overlay.remove();
    }, 1200);
  }

  async function fetchShopsJson() {
    for (const url of SHOPS_URLS) {
      try {
        const res = await fetch(`${url}?v=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) continue;

        const data = await res.json();
        if (Array.isArray(data)) return data;
      } catch (e) {}
    }

    return [];
  }

  async function loadShops() {
    const data = await fetchShopsJson();
    // Narrow map-only supplemental entry; master records take precedence.
    const verona = {"name":"Verona News","slug":"veronanews","logoKey":"veronanews","address1":"754 Allegheny River Blvd","city":"Verona","state":"Pennsylvania","zip":"15147","country":"USA","lat":40.5062982,"lng":-79.8430474,"hours":{"mon":"7 AM - 7 PM","tue":"7 AM - 7 PM","wed":"7 AM - 7 PM","thu":"7 AM - 7 PM","fri":"7 AM - 7 PM","sat":"7 AM - 7 PM","sun":"7 AM - 7 PM"},"features":{},"_mapOnly":true};
    if (!data.some(s => shopKey(s) === verona.slug)) data.push(verona);
    // Cigar Fathers location confirmed against the existing stable shop ID and address.
    try { const res = await fetch("/data/shops/cigarfathers.json?v=1", {cache:"no-store"}); if (res.ok) { const cf = await res.json(); const i = data.findIndex(s => shopKey(s) === "cigarfathers" && clean(s.address1) === cf.address1 && clean(s.city) === cf.city); if (i >= 0) data[i] = {...data[i], lat:cf.lat, lng:cf.lng, phone:cf.phone, hours:cf.hours, logoKey:cf.logoKey}; } } catch {}
    // New, verified Penn Hills map entry, with its independent shop details.
    try { const res = await fetch("/data/shops/smokerfriendlypennhills.json?v=1",{cache:"no-store"}); if(res.ok) { const sf = await res.json(); if(!data.some(s=>shopKey(s)===sf.slug)) data.push(sf); } } catch {}
    let verified = {};
    try {
      const response = await fetch("/map/taa-verified.json?v=3", {cache:"no-store"});
      if (response.ok) verified = await response.json();
    } catch {}
    directory = data
      .filter(shop => !CLOSED_MAP_LOCATIONS.has(closedMapIdentity(shop)))
      .map((shop) => {
        const v = verified[shop.slug];
        // Only enrich unchanged master entries without coordinates; a new master
        // update takes precedence. Unconfirmed/closed records remain in the list.
        const original = v && clean(shop.address1) === v.originalAddress && clean(shop.city) === v.originalCity;
        if (original && (getLat(shop) == null || getLng(shop) == null)) {
          if(v.status === "active") {
            const {lat,lng,address1,city,zip} = v;
            shop = {...shop,lat,lng,...(address1?{address1}:{}),...(city?{city}:{}),...(zip?{zip}:{}),...(v.phone?{phone:v.phone}:{}),...(v.website&&!shopWebsite(shop)?{website:v.website}:{}),...(v.hours?{hours:v.hours}:{})};
          } else {
            shop = {...shop,_verificationStatus:v.status};
          }
        }
        const lat = getLat(shop);
        const lng = getLng(shop);
        return { ...shop, _lat: lat, _lng: lng };
      })
      ;
    shops = directory.filter(hasCoords);
    renderResults();
  }

  function toGeoJson(list = shops) {
    return {
      type: "FeatureCollection",
      features: list.map((shop, index) => ({
        type: "Feature",
        properties: { index: shops.indexOf(shop), name: shopName(shop), key: shopKey(shop) },
        geometry: { type: "Point", coordinates: [shop._lng, shop._lat] }
      }))
    };
  }

  function initMap() {
    map = new mapboxgl.Map({
      container: "map",
      style: "mapbox://styles/mapbox/" + (currentTheme === "dark" ? "dark-v11" : "light-v11"),
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      pitch: 0,
      bearing: 0,
      antialias: true,
      attributionControl: true
    });

    map.on("load", () => {
      mapReady = true;
      if (currentTheme === "light") applyPremiumStyle(); else applyNavyStyle();
      add3DBuildings();
      addClusterLayers();
      updateMarkerVisibility();
      if (!initialShopView) fitToPittsburgh(0);
      else if (currentFilter === initialShopView) {
        const savedShops = mappedSelection();
        if (savedShops.length) fitToShops(savedShops);
      }

      map.on("zoom", updateMarkerVisibility);
      const updateViewport = () => {
        updateMarkerVisibility();
        if (viewportListOpen) renderResults();
      };
      map.on("moveend", updateViewport);
      map.on("resize", updateViewport);
      if (viewportListOpen) renderResults();
    });
    map.on("style.load", () => {
      if (!mapReady) return;
      if (currentTheme === "light") applyPremiumStyle(); else applyNavyStyle();
      add3DBuildings();
      addClusterLayers();
      refreshMapFilter();
    });
  }

  function applyPremiumStyle() {
    const layers = map.getStyle().layers || [];

    layers.forEach((layer) => {
      const id = layer.id || "";

      if (id.includes("poi") || id.includes("transit") || id.includes("airport")) {
        try { map.setLayoutProperty(id, "visibility", "none"); } catch {}
      }

      if (layer.type === "symbol") {
        try {
          map.setLayoutProperty(id, "visibility", "visible");
          map.setPaintProperty(id, "text-color", "#8e8e93");
          map.setPaintProperty(id, "text-halo-color", "#ffffff");
          map.setPaintProperty(id, "text-halo-width", 1.5);
        } catch {}
      }

      if (id.includes("water") && layer.type === "fill") {
        try { map.setPaintProperty(id, "fill-color", "#9ed7ee"); } catch {}
      }

      if ((id.includes("land") || id.includes("background")) && layer.type === "background") {
        try { map.setPaintProperty(id, "background-color", "#f4f4f5"); } catch {}
      }

      if ((id.includes("land") || id.includes("park")) && layer.type === "fill") {
        try { map.setPaintProperty(id, "fill-color", "#eeeeef"); } catch {}
      }

      if (id.includes("road") && layer.type === "line") {
        try {
          map.setPaintProperty(id, "line-color", "#b9b9bd");
          map.setPaintProperty(id, "line-opacity", 0.66);
        } catch {}
      }
    });

    try {
      map.setFog({
        color: "#ffffff",
        "high-color": "#d7d7da",
        "horizon-blend": 0.16
      });
    } catch {}
  }

  function applyNavyStyle() {
    const layers=map.getStyle().layers || [];
    const paint=(id,property,value)=>{try{map.setPaintProperty(id,property,value);}catch{}};
    for(const layer of layers){
      const id=layer.id || "", key=(id+" "+(layer["source-layer"] || "")).toLowerCase();
      if(id.startsWith("shop-") || id.startsWith("cigaros-")) continue;
      if(layer.type==="background") paint(id,"background-color","#11294e");
      if(layer.type==="fill"){
        if(/water|ocean/.test(key)) paint(id,"fill-color","#0a1b33");
        else if(/building/.test(key)){paint(id,"fill-color","#2a4163");paint(id,"fill-outline-color","#1e3455");}
        else if(/park|landuse|landcover|national|pitch/.test(key)) paint(id,"fill-color","#1a3451");
        else if(/land|world|country/.test(key)) paint(id,"fill-color","#142c50");
      }
      if(layer.type==="line"){
        if(/water/.test(key))paint(id,"line-color","#234567");
        else if(/road|bridge|tunnel|highway|street|motorway|path|rail|transportation/.test(key))paint(id,"line-color",/case|outline|shadow/.test(id)?"#0e203e":/motorway|major|primary|trunk/.test(id)?"#4e6382":"#354d70");
        else if(/admin|boundary/.test(key))paint(id,"line-color","#536987");
      }
      if(layer.type==="fill-extrusion")paint(id,"fill-extrusion-color","#2b4366");
      if(layer.type==="symbol"){
        paint(id,"text-color",/water/.test(key)?"#8daac9":"#bac9dc");
        paint(id,"text-halo-color","#10264a");
        paint(id,"text-halo-width",1);
        if(/poi|transit|airport/.test(id))try{map.setLayoutProperty(id,"visibility","none");}catch{}
      }
    }
    try{map.setFog({color:"#13294c","high-color":"#07172f","horizon-blend":0.12,"space-color":"#071326","star-intensity":0.12});}catch{}
  }

  function add3DBuildings() {
    if (map.getLayer("cigaros-3d-buildings")) return;

    const layers = map.getStyle().layers || [];
    const labelLayerId = layers.find(
      (layer) => layer.type === "symbol" && layer.layout && layer.layout["text-field"]
    )?.id;

    try {
      map.addLayer(
        {
          id: "cigaros-3d-buildings",
          source: "composite",
          "source-layer": "building",
          filter: ["==", "extrude", "true"],
          type: "fill-extrusion",
          minzoom: 14,
          paint: {
            "fill-extrusion-color": currentTheme === "dark" ? ["interpolate", ["linear"], ["get", "height"], 0, "#24395b", 80, "#304c74", 180, "#405b81"] : ["interpolate", ["linear"], ["get", "height"], 0, "#d6d6d8", 80, "#a7a7ab", 180, "#74747a"],
            "fill-extrusion-height": ["get", "height"],
            "fill-extrusion-base": ["get", "min_height"],
            "fill-extrusion-opacity": 0.9
          }
        },
        labelLayerId
      );
    } catch {}
  }

  function addClusterLayers() {
    if (map.getSource("shops")) {
      map.getSource("shops").setData(toGeoJson(mappedSelection()));
      return;
    }

    map.addSource("shops", {
      type: "geojson",
      data: toGeoJson(mappedSelection()),
      cluster: true,
      clusterMaxZoom: 8,
      clusterRadius: 46
    });

    map.addLayer({
      id: "shop-clusters",
      type: "circle",
      source: "shops",
      filter: ["has", "point_count"],
      maxzoom: 9,
      paint: {
        "circle-color": "#ff3b30",
        "circle-radius": ["step", ["get", "point_count"], 18, 10, 24, 40, 32],
        "circle-opacity": 0.96,
        "circle-stroke-width": 2,
        "circle-stroke-color": "rgba(255,255,255,.88)"
      }
    });

    map.addLayer({
      id: "shop-unclustered",
      type: "circle",
      source: "shops",
      filter: ["!", ["has", "point_count"]],
      maxzoom: 9,
      paint: { "circle-color": "#ff3b30", "circle-radius": 6, "circle-stroke-width": 1.5, "circle-stroke-color": "#ffffff" }
    });

    map.addLayer({
      id: "shop-cluster-count",
      type: "symbol",
      source: "shops",
      filter: ["has", "point_count"],
      maxzoom: 9,
      layout: {
        "text-field": "{point_count_abbreviated}",
        "text-font": ["DIN Offc Pro Medium", "Arial Unicode MS Bold"],
        "text-size": 13
      },
      paint: { "text-color": "#ffffff" }
    });

    if (clusterEventsWired) return;
    clusterEventsWired = true;
    map.on("click", "shop-clusters", (event) => {
      const feature = event.features?.[0];
      if (!feature) return;
      map.getSource("shops").getClusterExpansionZoom(feature.properties.cluster_id, (error, zoom) => {
        if (!error) map.easeTo({ center: feature.geometry.coordinates, zoom, pitch: 0, duration: 450 });
      });
    });
    map.on("click", "shop-unclustered", (event) => {
      const shop = shops[event.features?.[0]?.properties?.index];
      if (shop) setActiveShop(shop, markers.get(shop)?.getElement());
    });
    for (const layer of ["shop-clusters", "shop-unclustered"]) {
      map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
    }
  }

  function makeShopMarker(shop) {
    const el = document.createElement("button");
    el.className = "shop-pin shop-logo-pin";
    const icon = document.createElement("img");
    icon.alt = "";
    setLogoWithFallback(icon, shop);
    el.appendChild(icon);
    el.type = "button";
    el.setAttribute("aria-label", shopName(shop));
    el.addEventListener("click", () => setActiveShop(shop, el));
    return new mapboxgl.Marker({ element: el, anchor: "bottom" })
      .setLngLat([shop._lng, shop._lat]).addTo(map);
  }

  function updateMarkerVisibility() {
    const zoom = map.getZoom();
    const showPins = zoom >= 9 || currentFilter === "favorites" || ((openingPittsburgh || currentFilter === "pittsburgh") && zoom >= 7.5);
    const bounds = showPins ? map.getBounds() : null;
    const inView = bounds ? shops.filter(shop =>
      bounds.contains([shop._lng, shop._lat]) && matchesFilter(shop)
    ) : [];
    const visible = new Set(inView);
    for (const [shop, marker] of markers) {
      if (visible.has(shop)) continue;
      marker.remove();
      markers.delete(shop);
    }
    for (const shop of inView) {
      if (markers.has(shop)) continue;
      markers.set(shop, makeShopMarker(shop));
    }

    if (map.getLayer("shop-clusters")) {
      const showClusters = !showPins;
      map.setLayoutProperty("shop-clusters", "visibility", showClusters ? "visible" : "none");
      map.setLayoutProperty("shop-cluster-count", "visibility", showClusters ? "visible" : "none");
      map.setLayoutProperty("shop-unclustered", "visibility", showClusters ? "visible" : "none");
    }
  }

  function refreshMapFilter() {
    if (!map) return;
    const source = map.getSource("shops");
    if (source) source.setData(toGeoJson(mappedSelection()));
    updateMarkerVisibility();
  }

  function setActiveShop(shop, markerEl) {
    if (activeMarkerEl) activeMarkerEl.classList.remove("is-active");

    activeMarkerEl = markerEl;
    if (activeMarkerEl) activeMarkerEl.classList.add("is-active");

    if (map && hasCoords(shop)) map.easeTo({
      center: [shop._lng, shop._lat],
      zoom: Math.max(map.getZoom(), 15.4),
      pitch: 0,
      bearing: map.getBearing(),
      duration: 700,
      offset: [0, -90]
    });

    listOpen = false;
    viewportListOpen = false;
    const search = $("#mapSearch");
    if (search) search.value = "";
    renderResults();
    renderShopCard(shop);
  }


  function getLists() {
    try { const v=JSON.parse(localStorage.getItem(CUSTOM_LISTS_KEY)||"[]"); return Array.isArray(v)?v.filter(l=>l&&typeof l.name==="string"&&Array.isArray(l.shops)):[]; } catch { return []; }
  }
  function saveLists(lists) {
    try { localStorage.setItem(CUSTOM_LISTS_KEY,JSON.stringify(lists)); return true; } catch { return false; }
  }
  function sheetButton(label,action) {
    const b=document.createElement("button"); b.type="button"; b.className="map-sheet-action"; b.textContent=label;b.onclick=action;return b;
  }
  function showSheet(title) {
    const d=$("#mapSheet");d.classList.remove("map-address-sheet","map-filter-sheet","map-my-lists-sheet");$("#mapSheetTitle").textContent=title;
    const body=$("#mapSheetBody");body.replaceChildren();
    if(!d.open){d.showModal();$("#mapSheetTitle").focus({preventScroll:true});}return body;
  }
  function closeSheet(){ $("#mapSheet")?.close(); }
  function showAddress(address) {
    const body=showSheet(address);
    $("#mapSheet").classList.add("map-address-sheet");
    const button=sheetButton("Copy Address",async()=>{
      try { await navigator.clipboard.writeText(address.replace(/\n/g,", ")); button.textContent="Copied ✓"; }
      catch { button.textContent="Select address to copy"; }
    });body.append(button);
  }
  function openListSheet(shop=null) {
    const body=showSheet(shop?"Add to a List":"My Lists");
    if(!shop)$("#mapSheet").classList.add("map-my-lists-sheet");
    const lists=getLists();
    const key=shop&&shopKey(shop);
    function select(name) {
      viewportListOpen=false;
      selectedList=name;
      document.querySelectorAll(".map-filter[data-layer]").forEach(b=>{const active=b.dataset.layer==="lists";b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active));});
      closeSheet();applyFilter("lists");listOpen=true;renderResults();
    }
    function toggle(name) {
      const updated=getLists();const l=updated.find(x=>x.name===name);
      if(!l)return;
      l.shops=l.shops.includes(key)?l.shops.filter(s=>s!==key):[...l.shops,key];
      if(!saveLists(updated)){error.textContent="Could not save this list on this device.";return;}
      openListSheet(shop);
    }
    const chooseBuiltIn=(layer)=>{closeSheet();if(layer==="shops"){listOpen=false;const search=$("#mapSearch");if(search){search.value="";search.blur();}selectMapLayer("shops",false);return;}selectMapLayer(layer,true);};
    if(!shop){
      const createRow=(label,layer,icon,kind)=>{const row=sheetButton(label,()=>chooseBuiltIn(layer));row.classList.add("map-list-row");const mark=document.createElement("span");mark.className="map-list-mark "+kind;mark.innerHTML=icon;row.prepend(mark);const chevron=document.createElement("span");chevron.className="map-list-chevron";chevron.setAttribute("aria-hidden","true");chevron.textContent="›";row.append(chevron);body.append(row);};
      createRow("Favorites","favorites",'<svg viewBox="0 0 183.6 176.05" aria-hidden="true" class="map-favorite-star"><path class="star-outline" fill="currentColor" fill-rule="evenodd" d="M183.6,67.14h-70.23L91.81,0l-21.59,67.14H0l56.81,41.66-21.63,67.25,56.57-40.35h.02l56.65,40.35-21.63-67.25,56.82-41.66ZM123.41,141.53l-31.64-23.15-31.59,23.15,12.08-38.6-31.72-23.91h39.21l12.06-38.53,12.05,38.53h39.21l-31.73,23.91,12.08,38.6h0Z"/><path class="star-solid" fill="currentColor" d="M183.6,67.14h-70.23L91.81,0l-21.59,67.14H0l56.81,41.66-21.63,67.25,56.57-40.35h.02l56.65,40.35-21.63-67.25,56.82-41.66Z"/></svg>',"favorite");
      createRow("Bucket List","bucket",'<svg viewBox="0 0 48 48" aria-hidden="true" class="bucket-icon"><path d="M6 21V16L13 7L19 6L21 3H27L29 6L35 7L42 16V21" fill="none" stroke="#909196" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/><path d="M21 3H27" stroke="#606268" stroke-width="4.6" stroke-linecap="round"/><path d="M7 20L11 43Q24 48 37 43L41 20Z" fill="#ff641d"/><ellipse cx="24" cy="19" rx="17.5" ry="5.6" fill="#a5390d" stroke="#ff8248" stroke-width="1.8"/><path d="M7 24Q24 32 41 24M8 28Q24 36 40 28" fill="none" stroke="#ff9258" stroke-width="1.6" stroke-linecap="round"/></svg>',"bucket");
      createRow("Visited","visited",'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 2.6 2.6L16 9" stroke-linecap="round" stroke-linejoin="round"/></svg>',"visited");
      createRow("TAA","taa",'<img src="/img/icons/taa.svg" alt="">',"taa");
      createRow("USA Map","shops",'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>',"usa");
      createRow("Pittsburgh","pittsburgh",'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 21s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12Z"/><circle cx="12" cy="9" r="2.5"/></svg>',"pittsburgh");
    }else {
      for(const name of BUILTIN_MAP_LISTS)body.append(sheetButton((personalList(name).includes(key)?"✓  ":"＋  ")+name,()=>{if(togglePersonal(name,key)){updateBucketButton(shop);openListSheet(shop);}}));
    }
    lists.forEach(l=>body.append(sheetButton((shop?(l.shops.includes(key)?"✓  ":"＋  "):"")+l.name+(shop?"":"  ("+l.shops.length+")"),()=>shop?toggle(l.name):select(l.name))));
    const form=document.createElement("form");form.className="map-list-form";
    if(!shop){form.hidden=true;const add=sheetButton("+ Create new list",()=>{add.hidden=true;form.hidden=false;input.focus();});add.classList.add("map-list-create");body.append(add);}
    const input=document.createElement("input");input.placeholder="New list name";input.setAttribute("aria-label","New list name");input.maxLength=60;input.required=true;
    const create=document.createElement("button");create.type="submit";create.className="map-sheet-action";create.textContent="Create New List";
    const error=document.createElement("p");error.setAttribute("role","status");error.className="map-sheet-error";
    form.append(input,create,error);body.append(form);
    form.onsubmit=e=>{e.preventDefault();const name=input.value.trim();if(!name)return;const updated=getLists();
      if(["taa","pittsburgh","visited","bucket list","favorites"].includes(name.toLowerCase())||updated.some(l=>l.name.toLowerCase()===name.toLowerCase())){error.textContent="A list with that name already exists.";return;}
      updated.push({name,shops:key?[key]:[]});if(!saveLists(updated)){error.textContent="Could not save this list on this device.";return;}
      if(shop)openListSheet(shop);else select(name);
    };
  }

  function selectMapLayer(layer,open=true,preserveViewport=false){
    viewportListOpen=false;
    listOpen=open;
    const buttonLayer=["taa","pittsburgh","visited","lists"].includes(layer)?"lists":layer;
    document.querySelectorAll(".map-filter[data-layer]").forEach(b=>{const active=b.dataset.layer===buttonLayer;b.classList.toggle("active",active);b.setAttribute("aria-pressed",String(active));});
    applyFilter(layer,preserveViewport);
  }
  function openFilters(){
    const body=showSheet("Filters");
    $("#mapSheet").classList.add("map-filter-sheet");
    const draftAmenities=new Set(chosenAmenities),draftBrands=new Set(chosenBrands);
    const groups=document.createElement("div");groups.className="map-filter-groups";
    const close=document.createElement("button");close.type="button";close.className="map-filter-close";close.textContent="×";close.setAttribute("aria-label","Close filters");close.onclick=closeSheet;body.append(close);
    const makeGroup=(title,items,selected,disabled=()=>false,searchable=false)=>{
      const group=document.createElement("section");group.className="map-filter-group";
      const heading=document.createElement("h3");heading.textContent=title;group.append(heading);
      const scroll=document.createElement("div");scroll.className="map-filter-scroll";scroll.setAttribute("aria-label",title+" options");
      if(searchable){const search=document.createElement("input");search.type="search";search.className="map-brand-search";search.placeholder="Search brands";search.setAttribute("aria-label","Search brands");group.append(search);search.oninput=()=>{const q=search.value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();scroll.querySelectorAll(".map-filter-choice").forEach(row=>{row.hidden=!row.dataset.search.includes(q);});};}
      for(const [key,label] of items){
        const row=document.createElement("label");row.className="map-filter-choice";row.dataset.search=label.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
        const box=document.createElement("input");box.type="checkbox";box.checked=selected.has(key);box.disabled=disabled(key);box.onchange=()=>{box.checked?selected.add(key):selected.delete(key);};
        const icon=document.createElement("span");icon.className="map-filter-icon"+(key==="noAlcohol"?" prohibited":"");const img=document.createElement("img");img.alt="";img.src=(searchable?"/img/icons/brands/"+BRAND_ICONS[key]:"/img/icons/"+AMENITY_ICONS[key])+".svg";icon.append(img);
        const name=document.createElement("span");name.className="map-filter-name";name.textContent=label;row.append(icon,name,box);if(box.disabled)row.classList.add("unavailable");scroll.append(row);
      }
      group.append(scroll);groups.append(group);
    };
    makeGroup("Amenities",AMENITY_FILTERS,draftAmenities,k=>k==="nflSundayTicket"&&!directory.some(s=>isTruthy(s.features?.nflSundayTicket)));
    makeGroup("Carries",BRAND_FILTERS.map(k=>[k,k]),draftBrands,k=>k!=="Davidoff",true);
    body.append(groups);
    const actions=document.createElement("div");actions.className="map-filter-sheet-actions";
    actions.append(sheetButton("Clear",()=>{draftAmenities.clear();draftBrands.clear();groups.querySelectorAll('input[type="checkbox"]').forEach(x=>x.checked=false);}),sheetButton("Done",()=>{chosenAmenities=draftAmenities;chosenBrands=draftBrands;closeSheet();refreshMapFilter();if(!viewportListOpen&&chosenBrands.has("Davidoff")&&currentFilter==="shops"){openingPittsburgh=false;fitToUSA();}listOpen=true;renderResults();updateFilterCount();}));
    body.append(actions);
  }
  function updateFilterCount(){const n=chosenAmenities.size+chosenBrands.size;const badge=$("#filterCount");if(badge){badge.textContent=n;badge.hidden=!n;}$("#mapFilterBtn")?.classList.toggle("active",n>0);}
  function renderShopCard(shop) {
    const card = $("#shopCard");
    const logo = $("#cardLogo");
    const name = $("#cardName");
    const city = $("#cardCity");
    const status = $("#cardStatus");
    const openBtn = $("#cardOpenBtn");
    const favBtn = $("#cardFavBtn");
    const details = $("#cardDetails");

    if (!card) return;

    let closeBtn = card.querySelector(".map-card-close");
    if (!closeBtn) {
      closeBtn = document.createElement("button");
      closeBtn.className = "map-card-close";
      closeBtn.type = "button";
      closeBtn.textContent = "×";
      closeBtn.setAttribute("aria-label", "Close shop details");
      card.appendChild(closeBtn);
    }

    closeBtn.onclick = (e) => {
      e.stopPropagation();
      card.classList.remove("expanded");
      card.hidden = true;
      activeMarkerEl?.classList.remove("is-active");
      activeMarkerEl = null;
    };

    card.classList.remove("expanded");

    ensureMetaRow(city, status, favBtn);

    if (name) name.textContent = shopName(shop);
    if (city) city.textContent = shopCityState(shop) || "Cigar shop";
    if (logo) setLogoWithFallback(logo, shop);

    const statusLabels = {closed:"Reported closed",temporary:"Temporarily closed",uncertain:"Location needs review"};
    const s = shop._verificationStatus ? {open:false,label:statusLabels[shop._verificationStatus]} : computeStatus(shop);

    if (status) {
      status.textContent = s?.label || "";
      status.title = s?.detail || "";
      status.hidden = !s;
      status.className = `map-card-status ${s?.open ? "open" : "closed"}`;
    }

    if (openBtn) { openBtn.hidden = !!shop._mapOnly; if (!shop._mapOnly) openBtn.href = "/shops/shop-page.html?shop=" + encodeURIComponent(clean(shop.slug || shopKey(shop))); }
    const call = $("#cardCall"), dir = $("#cardDirections"), web = $("#cardWeb");
    const phone = shopPhone(shop), address = fullShopAddress(shop), website = shopWebsite(shop);
    if (call) { call.hidden = !phone; if (phone) call.href = "tel:" + phone.replace(/[^+0-9]/g, ""); }
    if (dir) { dir.hidden = !shopAddress(shop); dir.onclick = () => showAddress(address); }
    $("#cardListAdd").onclick = () => openListSheet(shop);
    updateBucketButton(shop);
    $("#cardBucketBtn").onclick = e => {e.stopPropagation();if(togglePersonal("Bucket list",shopKey(shop)))updateBucketButton(shop);};
    if (web) { web.hidden = !website; if (website) { try { const u = new URL(/^https?:\/\//i.test(website) ? website : "https://" + website); if (!["http:","https:"].includes(u.protocol)) throw Error(); web.href = u.href; } catch { web.hidden = true; } } }
    const expand = $("#cardExpandBtn");
    const setExpanded = on => { card.classList.toggle("expanded",on); if(expand){expand.setAttribute("aria-expanded",String(on));expand.setAttribute("aria-label",on?"Collapse shop details":"Expand shop details");} };
    let suppressClickUntil = 0;
    setExpanded(false);
    if (expand) expand.onclick = () => { if(Date.now()>suppressClickUntil) setExpanded(!card.classList.contains("expanded")); };


    if (favBtn) {
      favBtn.innerHTML = `<svg viewBox="0 0 183.6 176.05" aria-hidden="true" class="map-favorite-star"><path class="star-outline" fill="currentColor" fill-rule="evenodd" d="M183.6,67.14h-70.23L91.81,0l-21.59,67.14H0l56.81,41.66-21.63,67.25,56.57-40.35h.02l56.65,40.35-21.63-67.25,56.82-41.66ZM123.41,141.53l-31.64-23.15-31.59,23.15,12.08-38.6-31.72-23.91h39.21l12.06-38.53,12.05,38.53h39.21l-31.73,23.91,12.08,38.6h0Z"/><path class="star-solid" fill="currentColor" d="M183.6,67.14h-70.23L91.81,0l-21.59,67.14H0l56.81,41.66-21.63,67.25,56.57-40.35h.02l56.65,40.35-21.63-67.25,56.82-41.66Z"/></svg>`;
      favBtn.setAttribute("aria-label", isFavorite(shop) ? "Remove favorite" : "Add favorite");
      favBtn.classList.toggle("active", isFavorite(shop));

      favBtn.onclick = (e) => {
        e.stopPropagation();
        toggleFavorite(shop);
      };
    }

    if (details) {
      const address = fullShopAddress(shop);
      const klass = shopClass(shop);
      const amenityItems = getAmenityItems(shop);

      details.innerHTML = `
        <div class="map-detail-grid">
          <section class="map-card-icon-section">
            <h3 class="map-detail-section-title">Amenities</h3>
            <div class="map-feature-chips">
              ${amenityItems.map(([slug,label])=>`<button class="map-feature-item ${slug==="alcoholprohibited"?"prohibited":""}" type="button" data-label="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"><img class="map-feature-icon" src="${featureIconPath(slug)}" alt=""></button>`).join("") || `<span class="map-card-info-empty">No amenities listed</span>`}
            </div>
          </section>
          <section class="map-card-icon-section map-card-brands">
            <h3 class="map-detail-section-title">Brands</h3>
            <div class="map-feature-chips">${BRAND_FILTERS.filter(b=>b==="Davidoff"&&isTruthy(shop.features?.davidoff)).map(b=>`<button class="map-feature-item" type="button" data-label="${escapeHtml(b)}" aria-label="${escapeHtml(b)}"><img class="map-feature-icon" src="/img/icons/brands/${BRAND_ICONS[b]}.svg" alt=""></button>`).join("")||`<span class="map-card-info-empty">No brands listed</span>`}</div>
          </section>
          ${klass ? `
            <div class="map-detail-row">
              <div class="map-detail-k">Shop Class</div>
              <div class="map-detail-v">${escapeHtml(klass)}</div>
            </div>
          ` : ""}


          <div class="map-hours-block">
            <div class="map-detail-k">Hours</div>
            <div class="map-hours-summary">${escapeHtml(s?.summary || (shop._verificationStatus ? statusLabels[shop._verificationStatus] : allHoursHtml(shop) ? "See the shop's posted hours." : "Hours unavailable"))}</div>
            ${allHoursHtml(shop) ? `<button class="map-hours-toggle" type="button" aria-expanded="false">View all hours <span aria-hidden="true">⌄</span></button>${allHoursHtml(shop)}` : ""}
          </div>

        </div>
      `;

      details.querySelectorAll(".map-hours-toggle").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const all = btn.parentElement.querySelector(".map-hours-all");
          if (all) {
            all.hidden = !all.hidden;
            btn.setAttribute("aria-expanded",String(!all.hidden));
            btn.innerHTML = all.hidden ? 'View all hours <span aria-hidden="true">⌄</span>' : 'Hide all hours <span aria-hidden="true">⌃</span>';
          }
        });
      });

      details.querySelectorAll(".map-feature-item").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          showFeatureOverlay(btn.getAttribute("data-label") || "");
        });
      });
    }

    card.onclick = (e) => {
      if (Date.now()<suppressClickUntil || e.target.closest("button,a,.map-card-details")) return;
      setExpanded(!card.classList.contains("expanded"));
    };

    // Swipe the handle, header, or bottom hint; preserve action taps and content scrolling.
    let start=null;
    card.onpointerdown=e=>{
      if(e.button!==0 || (!e.target.closest("#cardExpandBtn") && (e.target.closest("button,a,.map-card-details,.map-card-actions") || !e.target.closest(".map-card-main"))))return;
      start={id:e.pointerId,x:e.clientX,y:e.clientY};
    };
    card.onpointercancel=()=>{start=null;};
    card.onpointerup=e=>{
      if(!start||start.id!==e.pointerId)return;
      const dy=e.clientY-start.y,dx=e.clientX-start.x;start=null;
      if(Math.abs(dy)<23||Math.abs(dy)<Math.abs(dx))return;
      suppressClickUntil=Date.now()+400;
      setExpanded(dy<0);
    };
    card.hidden = false;
  }

  function wireCardDrag(card) {
    card.onpointerdown = (e) => {
      dragStartY = e.clientY;
      dragStartTime = Date.now();
    };

    card.onpointerup = (e) => {
      if (dragStartY == null) return;

      const diff = e.clientY - dragStartY;
      const quick = Date.now() - dragStartTime < 280;

      if (diff < -35 || (quick && diff < -12)) card.classList.add("expanded");
      if (diff > 35 || (quick && diff > 12)) card.classList.remove("expanded");

      dragStartY = null;
    };
  }

  function fitToUSA(duration = 650) {
    map.fitBounds(USA_BOUNDS, { padding: { top: 116, bottom: 52, left: 18, right: 18 }, pitch: 0, bearing: 0, duration });
  }

  function fitToPittsburgh(duration = 900) {
    const local = shops.filter(isPittsburgh);
    if (!local.length) { fitToUSA(duration); return; }
    const bounds = new mapboxgl.LngLatBounds();
    local.forEach(shop => bounds.extend([shop._lng, shop._lat]));
    map.fitBounds(bounds, {padding:{top:124,left:24,right:24,bottom:44},maxZoom:11,pitch:0,bearing:0,duration});
  }

  function fitToShops(list = shops) {
    if (!list.length) return;

    const bounds = new mapboxgl.LngLatBounds();
    list.forEach((shop) => bounds.extend([shop._lng, shop._lat]));

    map.fitBounds(bounds, {
      padding: { top: 118, left: 60, right: 60, bottom: 160 },
      maxZoom: list.length === 1 ? 12 : 8.5,
      duration: 900
    });
  }

  function applyFilter(filter,preserveViewport=false) {
    openingPittsburgh = false;
    currentFilter = filter;

    const card = $("#shopCard");
    if (card) card.hidden = true;
    activeMarkerEl?.classList.remove("is-active");
    activeMarkerEl = null;

    if (!map) { renderResults(); return; }
    if (preserveViewport) { /* Keep the current map region. */ }
    else if (["favorites","bucket","visited","lists"].includes(filter)) {
      const favs = mappedSelection();
      if (favs.length) fitToShops(favs);
    } else if (filter === "pittsburgh") {
      fitToPittsburgh();
    } else {
      fitToUSA();
    }

    refreshMapFilter();
    renderResults();
  }

  function findNearestShop(lng, lat) {
    let best = null;
    let bestDist = Infinity;

    mappedSelection().forEach((shop) => {
      const dx = shop._lng - lng;
      const dy = shop._lat - lat;
      const d = (dx * Math.cos(lat*Math.PI/180)) ** 2 + dy * dy;

      if (d < bestDist) {
        best = shop;
        bestDist = d;
      }
    });

    return best;
  }

  const atlantaSearch = query => /^atlanta(?:\s*,?\s*(?:ga|georgia))?$/.test(query);
  function atlantaMiles(shop) {
    if (!hasCoords(shop)) return Infinity;
    const rad = Math.PI / 180;
    const a = Math.sin((shop._lat - 33.749) * rad / 2) ** 2
      + Math.cos(33.749 * rad) * Math.cos(shop._lat * rad) * Math.sin((shop._lng + 84.388) * rad / 2) ** 2;
    return 3959 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  const isAtlantaCity = s => /^(ga|georgia)$/i.test(clean(s.state)) && /^atlanta$/i.test(clean(s.city));
  function resultsFor(query) {
    const metro = atlantaSearch(query);
    return directory.filter(matchesFilter).filter(s => {
      if (!query) return true;
      if (metro) return isAtlantaCity(s) || atlantaMiles(s) <= 30;
      return [shopName(s), shopCityState(s), shopAddress(s), s.state, s.zip].join(" ").toLowerCase().includes(query);
    }).sort((a,b) => (metro ? Number(isAtlantaCity(b)) - Number(isAtlantaCity(a)) : 0) || shopName(a).localeCompare(shopName(b)));
  }

  function viewportResults(results) {
    if (!mapReady) return [];
    const bounds = map.getBounds();
    const west = bounds.getWest(), east = bounds.getEast();
    const south = bounds.getSouth(), north = bounds.getNorth();
    return results.filter(shop => {
      if (!hasCoords(shop) || shop._lat < south || shop._lat > north) return false;
      // The camera may be over a wrapped copy of the world.
      const lng = shop._lng + 360 * Math.ceil((west - shop._lng) / 360);
      return lng <= east;
    });
  }

  function renderResults() {
    const panel = $("#mapResults"), list = $("#mapResultList"), head = $("#mapResultsHead");
    if (!panel || !list) return;
    const query = clean($("#mapSearch")?.value).toLowerCase();
    panel.hidden = !(listOpen || query);
    $("#mapViewportListBtn")?.setAttribute("aria-expanded", String(viewportListOpen && !panel.hidden));
    document.querySelectorAll(".map-filter[data-layer]").forEach(b => b.setAttribute("aria-expanded",String((b.dataset.layer===currentFilter||(b.dataset.layer==="lists"&&["taa","pittsburgh","visited"].includes(currentFilter))) && !panel.hidden)));
    if (panel.hidden) { list.replaceChildren(); return; }
    const results = viewportListOpen ? viewportResults(resultsFor("")) : resultsFor(query);
    if (head) head.textContent = (viewportListOpen ? "On this map · " : atlantaSearch(query) ? "Atlanta area · " : "") + (currentFilter==="lists"?selectedList+" · ":currentFilter==="visited"?"Visited · ":currentFilter==="bucket"?"Bucket list · ":currentFilter==="favorites"?"Favorites · ":"")+results.length + (results.length===1 ? " shop" : " shops");
    list.replaceChildren();
    const addResult = shop => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "map-result";
      const img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      setLogoWithFallback(img,shop);
      const info = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = shopName(shop);
      const sub = document.createElement("small");
      const notes = {closed:"Reported closed",temporary:"Temporarily closed",uncertain:"Location needs review"};
      sub.textContent = (shopCityState(shop) || "Shop") + (hasCoords(shop) ? "" : " · " + (notes[shop._verificationStatus] || "No map pin yet"));
      info.append(title,sub);
      const arrow = document.createElement("span");
      arrow.textContent = "›";
      btn.append(img,info,arrow);
      btn.onclick = () => setActiveShop(shop,markers.get(shop)?.getElement());
      list.append(btn);
    };
    if (!results.length) { list.textContent = viewportListOpen ? (mapReady ? "No matching shops in this map area." : "Loading map…") : "No matching shops."; return; }
    let next = 0;
    const more = document.createElement("button");
    more.type = "button";
    more.className = "map-result";
    more.textContent = "Show more shops";
    const addPage = () => {
      more.remove();
      results.slice(next, next + 60).forEach(addResult);
      next += 60;
      if (next < results.length) list.append(more);
    };
    more.addEventListener("click", addPage);
    addPage();
  }

  function applyTheme(theme, changeMap = true) {
    currentTheme = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = currentTheme;
    document.documentElement.style.colorScheme = currentTheme;
    try {localStorage.setItem("theme",currentTheme);}catch{}
    const t = $("#mapThemeBtn");
    if(t){t.setAttribute("aria-pressed", String(currentTheme==="dark"));t.setAttribute("aria-label",currentTheme==="dark"?"Switch to light mode":"Switch to dark mode");}
    if(changeMap && map) map.setStyle("mapbox://styles/mapbox/" + (currentTheme==="dark"?"dark-v11":"light-v11"));
  }

  function wireUI() {
    $("#mapSheetClose")?.addEventListener("click",closeSheet);
    $("#mapSheet")?.addEventListener("click",e=>{if(e.target===$("#mapSheet"))closeSheet();});
    $("#mapThemeBtn")?.addEventListener("click",()=>applyTheme(currentTheme==="dark"?"light":"dark"));
    const searchBox = $("#mapSearch");
    searchBox?.addEventListener("input", () => {
      if (viewportListOpen && clean(searchBox.value)) {
        viewportListOpen = false;
        listOpen = false;
      }
      renderResults();
    });
    searchBox?.addEventListener("keydown", e => {
      const query = clean(searchBox.value).toLowerCase();
      if (e.key !== "Enter" || e.isComposing || !query || !mapReady) return;
      const mapped = resultsFor(query).filter(hasCoords);
      if (!mapped.length) return;
      e.preventDefault();
      searchBox.blur();
      fitToShops(mapped);
    });
    $("#map")?.addEventListener("click", e => {
      const panel=$("#mapResults");
      if (!panel || panel.hidden || e.target.closest(".mapboxgl-ctrl, .shop-pin")) return;
      listOpen=false;
      viewportListOpen=false;
      const search=$("#mapSearch"); if(search){search.value="";search.blur();}
      renderResults();
    });
    $("#mapFilterBtn")?.addEventListener("click",openFilters);
    $("#mapSavedListsBtn")?.addEventListener("click", () => openListSheet());
    $("#mapViewportListBtn")?.addEventListener("click", () => {
      viewportListOpen = !viewportListOpen;
      listOpen = viewportListOpen;
      if (viewportListOpen) {
        if (searchBox) {
          searchBox.value = "";
          searchBox.blur();
        }
        $("#shopCard").hidden = true;
      }
      renderResults();
    });

    $("#mapLocateBtn")?.addEventListener("click", () => {
      const notice=$("#mapNotice");
      const showNotice=message=>{if(notice){notice.textContent=message;notice.hidden=false;setTimeout(()=>{notice.hidden=true;},4500);}};
      if (!navigator.geolocation) {showNotice("Location is unavailable on this device.");return;}
      if (!map) {showNotice("Map is unavailable in this browser.");return;}
      navigator.geolocation.getCurrentPosition((pos) => {
        const lng = pos.coords.longitude;
        const lat = pos.coords.latitude;
        if (userMarker) userMarker.remove();
        const el = document.createElement("div");
        el.className = "user-marker";
        el.setAttribute("aria-label","Your current location");
        userMarker = new mapboxgl.Marker({element:el}).setLngLat([lng,lat]).addTo(map);
        const card=$("#shopCard");if(card)card.hidden=true;
        activeMarkerEl?.classList.remove("is-active");activeMarkerEl=null;
        listOpen=false;const search=$("#mapSearch");if(search)search.value="";
        selectMapLayer("shops",false);
        map.easeTo({center:[lng,lat],zoom:13.8,pitch:0,duration:900});
      },() => showNotice("Allow location access to see your current location."),{enableHighAccuracy:true,timeout:10000,maximumAge:30000});
    });

    document.querySelectorAll(".map-filter[data-layer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const layer=btn.dataset.layer || "shops";
        const active=btn.getAttribute("aria-pressed")==="true";
        if(layer==="lists"){openListSheet();return;}
        if(active){
          const search=$("#mapSearch"); if(search){search.value="";search.blur();}
          selectMapLayer("shops",false,true);return;
        }
        selectMapLayer(layer,true);
      });
    });
  }

  async function init() {
    let savedTheme = "light";
    try { savedTheme=localStorage.getItem("theme") || "light"; }catch{}
    applyTheme(savedTheme,false);
    await loadShops();
    wireUI();
    if (initialShopView) selectMapLayer(initialShopView,true);
    initMap();
  }

  init().catch((err) => {
    console.error("[map.js] init failed:", err);
    const notice = $("#mapNotice");
    if (notice) { notice.hidden = false; notice.textContent = "Map unavailable in this browser. Try opening in Safari or a browser with WebGL enabled."; }
  });
})();

