// Real, zoomable/pannable world map for the Journeys page.
// Country shapes come from a vendored Natural Earth TopoJSON file
// (static/vendor/world-110m.json, via topojson-client) -- no tile server,
// no network access needed at demo time. Projection is plain
// equirectangular (lon/lat mapped linearly into a 960x480 box), which is
// enough accuracy for "where in the Mediterranean did this vase end up."
async function renderJourneyMap(container, data) {
  var WORLD_W = 960, WORLD_H = 480;
  var MIN_SCALE = 1, MAX_SCALE = 30;

  function project(lon, lat) {
    return [
      ((lon + 180) / 360) * WORLD_W,
      ((90 - lat) / 180) * WORLD_H,
    ];
  }

  function ringToPath(ring) {
    return ring
      .map(function (pt, i) {
        var xy = project(pt[0], pt[1]);
        return (i === 0 ? "M" : "L") + xy[0].toFixed(1) + "," + xy[1].toFixed(1);
      })
      .join(" ") + "Z";
  }

  function geometryToPath(geometry) {
    if (geometry.type === "Polygon") {
      return geometry.coordinates.map(ringToPath).join(" ");
    }
    if (geometry.type === "MultiPolygon") {
      return geometry.coordinates
        .map(function (poly) { return poly.map(ringToPath).join(" "); })
        .join(" ");
    }
    return "";
  }

  var svgns = "http://www.w3.org/2000/svg";
  function el(tag, attrs) {
    var e = document.createElementNS(svgns, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }

  // --- Load country shapes ---
  var topology = await fetch(container.dataset.worldUrl).then(function (r) { return r.json(); });
  var countries = topojson.feature(topology, topology.objects.countries).features;

  // --- Build DOM ---
  container.innerHTML = "";
  var wrap = document.createElement("div");
  wrap.className = "map-svg-wrap";
  container.appendChild(wrap);

  var svg = el("svg", {
    viewBox: "0 0 " + WORLD_W + " " + WORLD_H,
    role: "img",
    "aria-label": "World map of where vessels were made and found",
  });
  wrap.appendChild(svg);

  var ocean = el("rect", { x: 0, y: 0, width: WORLD_W, height: WORLD_H, class: "ocean" });
  svg.appendChild(ocean);

  var zoomLayer = el("g", { id: "zoom-layer" });
  svg.appendChild(zoomLayer);

  var countryLayer = el("g", { class: "countries" });
  zoomLayer.appendChild(countryLayer);
  countries.forEach(function (feature) {
    var path = el("path", { d: geometryToPath(feature.geometry), class: "country" });
    countryLayer.appendChild(path);
  });

  var markerLayer = el("g", { class: "markers" });
  zoomLayer.appendChild(markerLayer);

  var lonMin = Infinity, lonMax = -Infinity, latMin = Infinity, latMax = -Infinity;
  data.forEach(function (v) {
    [[v.prod_lon, v.prod_lat], [v.find_lon, v.find_lat]].forEach(function (p) {
      if (p[0] == null || p[1] == null) return;
      lonMin = Math.min(lonMin, p[0]); lonMax = Math.max(lonMax, p[0]);
      latMin = Math.min(latMin, p[1]); latMax = Math.max(latMax, p[1]);
    });
  });

  data.forEach(function (v, i) {
    var prod = project(v.prod_lon, v.prod_lat);
    var prodCircle = el("circle", { cx: prod[0], cy: prod[1], r: 5, class: "marker marker-prod", "data-i": i });
    prodCircle.appendChild(el("title", {})).textContent = v.name + " — made here";
    markerLayer.appendChild(prodCircle);

    if (v.find_lat != null && v.find_lon != null) {
      var find = project(v.find_lon, v.find_lat);
      var line = el("line", { x1: prod[0], y1: prod[1], x2: find[0], y2: find[1], class: "journey-line", "data-i": i });
      markerLayer.appendChild(line);
      var findCircle = el("circle", { cx: find[0], cy: find[1], r: 5, class: "marker marker-find", "data-i": i });
      findCircle.appendChild(el("title", {})).textContent = v.name + " — found here";
      markerLayer.appendChild(findCircle);
    }
  });

  // --- Info caption ---
  var info = document.createElement("div");
  info.className = "map-info";
  info.textContent = "Click a vessel on the map, or a row in the table below, to see its journey. Scroll to zoom, drag to pan.";
  container.appendChild(info);

  // --- Zoom / pan state ---
  var view = { x: 0, y: 0, k: 1 };

  function fitToData() {
    var pad = 8; // degrees
    var a = project(lonMin - pad, latMax + pad);
    var b = project(lonMax + pad, latMin - pad);
    var bw = b[0] - a[0], bh = b[1] - a[1];
    var cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
    var k = Math.min((WORLD_W * 0.92) / bw, (WORLD_H * 0.92) / bh);
    k = Math.max(MIN_SCALE, Math.min(k, MAX_SCALE));
    view = { x: WORLD_W / 2 - cx * k, y: WORLD_H / 2 - cy * k, k: k };
    applyView();
  }

  function applyView() {
    zoomLayer.setAttribute("transform", "translate(" + view.x + "," + view.y + ") scale(" + view.k + ")");
    markerLayer.querySelectorAll(".marker").forEach(function (m) {
      m.setAttribute("r", 5 / view.k);
      m.setAttribute("stroke-width", 1.5 / view.k);
    });
    markerLayer.querySelectorAll(".journey-line").forEach(function (l) {
      l.style.strokeWidth = (l.classList.contains("active") ? 2.5 : 1.5) / view.k;
    });
    countryLayer.querySelectorAll(".country").forEach(function (c) {
      c.style.strokeWidth = 0.75 / view.k;
    });
  }

  function clientToSvg(clientX, clientY) {
    var rect = svg.getBoundingClientRect();
    return [
      ((clientX - rect.left) / rect.width) * WORLD_W,
      ((clientY - rect.top) / rect.height) * WORLD_H,
    ];
  }

  function zoomBy(factor, atClient) {
    var at = atClient ? clientToSvg(atClient[0], atClient[1]) : [WORLD_W / 2, WORLD_H / 2];
    var worldX = (at[0] - view.x) / view.k;
    var worldY = (at[1] - view.y) / view.k;
    var newK = Math.max(MIN_SCALE, Math.min(view.k * factor, MAX_SCALE));
    view = { x: at[0] - worldX * newK, y: at[1] - worldY * newK, k: newK };
    applyView();
  }

  svg.addEventListener("wheel", function (e) {
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 1.2 : 1 / 1.2, [e.clientX, e.clientY]);
  }, { passive: false });

  var dragging = false, lastX = 0, lastY = 0;
  svg.addEventListener("mousedown", function (e) {
    dragging = true; lastX = e.clientX; lastY = e.clientY;
    svg.classList.add("dragging");
  });
  window.addEventListener("mousemove", function (e) {
    if (!dragging) return;
    var rect = svg.getBoundingClientRect();
    view.x += ((e.clientX - lastX) / rect.width) * WORLD_W;
    view.y += ((e.clientY - lastY) / rect.height) * WORLD_H;
    lastX = e.clientX; lastY = e.clientY;
    applyView();
  });
  window.addEventListener("mouseup", function () {
    dragging = false;
    svg.classList.remove("dragging");
  });

  // --- Controls ---
  var controls = document.createElement("div");
  controls.className = "map-controls";
  var zoomIn = document.createElement("button");
  zoomIn.type = "button"; zoomIn.textContent = "+"; zoomIn.setAttribute("aria-label", "Zoom in");
  var zoomOut = document.createElement("button");
  zoomOut.type = "button"; zoomOut.textContent = "−"; zoomOut.setAttribute("aria-label", "Zoom out");
  var reset = document.createElement("button");
  reset.type = "button"; reset.textContent = "Reset view";
  zoomIn.addEventListener("click", function () { zoomBy(1.4); });
  zoomOut.addEventListener("click", function () { zoomBy(1 / 1.4); });
  reset.addEventListener("click", fitToData);
  controls.appendChild(zoomIn);
  controls.appendChild(zoomOut);
  controls.appendChild(reset);
  wrap.appendChild(controls);

  fitToData();

  // --- Click to highlight ---
  function highlight(i) {
    markerLayer.querySelectorAll("[data-i]").forEach(function (m) { m.classList.remove("active"); });
    markerLayer.querySelectorAll('[data-i="' + i + '"]').forEach(function (m) { m.classList.add("active"); });
    applyView();
    var v = data[i];
    if (v.find_lat != null) {
      info.textContent = v.name + ": " + Math.round(v.km) + " km from where it was made to where it was found (now in " + v.country + ").";
    } else {
      info.textContent = v.name + ": findspot unknown. Now in " + v.country + ".";
    }
  }

  markerLayer.addEventListener("click", function (e) {
    var target = e.target.closest("[data-i]");
    if (target) highlight(parseInt(target.getAttribute("data-i"), 10));
  });

  return { highlight: highlight };
}
