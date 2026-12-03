// Real, zoomable/pannable world map for the Journeys page.
// Country shapes come from a vendored Natural Earth TopoJSON file
// (static/vendor/world-110m.json, via topojson-client) -- no tile server,
// no network access needed at demo time. Projection is plain
// equirectangular (lon/lat mapped linearly into a 960x480 box), which is
// enough accuracy for "where in the Mediterranean did this vase end up."
async function renderJourneyMap(container, data, placeLabels) {
  var WORLD_W = 960, WORLD_H = 480;
  var MIN_SCALE = 1, MAX_SCALE = 30;

  // Single source of truth for marker/legend appearance -- the legend
  // reads these same values instead of duplicating them in CSS.
  var COLORS = {
    made: "#AF4522",
    found: "#3A6EA5",
    ring: "#FCFAF6",
    selected: "#8C3418",
  };
  var BASE_R = 5;        // "made here" circle radius
  var BASE_SQUARE = 9;   // "found here" square side
  var RING_WIDTH = 2;
  var RING_WIDTH_SELECTED = 3;
  var SELECTED_SCALE = 1.3;

  // Modern country names are orientation-only labels, not pulled from any
  // dataset -- five hand-picked points roughly centered on each country.
  var MODERN_COUNTRIES = [
    { name: "Italy", lat: 42.5, lon: 12.5 },
    { name: "Greece", lat: 39.5, lon: 22.0 },
    { name: "Turkey", lat: 39.0, lon: 35.0 },
    { name: "Libya", lat: 27.0, lon: 17.0 },
    { name: "Tunisia", lat: 34.0, lon: 9.5 },
  ];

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

  // --- Load country + coastline shapes ---
  var topology = await fetch(container.dataset.worldUrl).then(function (r) { return r.json(); });
  var countries = topojson.feature(topology, topology.objects.countries).features;
  var landRaw = topojson.feature(topology, topology.objects.land);
  var landFeatures = landRaw.type === "FeatureCollection" ? landRaw.features : [landRaw];
  var coastlineD = landFeatures.map(function (f) { return geometryToPath(f.geometry); }).join(" ");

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

  svg.appendChild(el("rect", { x: 0, y: 0, width: WORLD_W, height: WORLD_H, class: "sea" }));

  var zoomLayer = el("g", { id: "zoom-layer" });
  svg.appendChild(zoomLayer);

  var countryLayer = el("g", { class: "countries" });
  zoomLayer.appendChild(countryLayer);
  countries.forEach(function (feature) {
    countryLayer.appendChild(el("path", { d: geometryToPath(feature.geometry), class: "country" }));
  });

  var coastlineLayer = el("path", { d: coastlineD, class: "coastline" });
  zoomLayer.appendChild(coastlineLayer);

  // Modern country labels sit just above the land, below the journey data
  // and ancient labels, reinforcing that they're background context.
  var modernLabelLayer = el("g", { class: "modern-labels" });
  zoomLayer.appendChild(modernLabelLayer);
  MODERN_COUNTRIES.forEach(function (c) {
    var xy = project(c.lon, c.lat);
    var t = el("text", {
      x: xy[0], y: xy[1], "data-x": xy[0], "data-y": xy[1],
      class: "label-modern", "text-anchor": "middle",
    });
    t.textContent = c.name.toUpperCase();
    modernLabelLayer.appendChild(t);
  });

  var markerLayer = el("g", { class: "markers" });
  zoomLayer.appendChild(markerLayer);

  var ancientLabelLayer = el("g", { class: "ancient-labels" });
  zoomLayer.appendChild(ancientLabelLayer);
  (placeLabels || []).forEach(function (p) {
    var xy = project(p.lon, p.lat);
    var t = el("text", {
      x: xy[0], y: xy[1], "data-x": xy[0], "data-y": xy[1],
      class: "label-ancient",
    });
    t.textContent = p.name;
    ancientLabelLayer.appendChild(t);
  });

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
    var prodMarker = el("circle", {
      cx: prod[0], cy: prod[1], "data-cx": prod[0], "data-cy": prod[1],
      class: "marker marker-prod", "data-i": i, fill: COLORS.made,
    });
    prodMarker.appendChild(el("title", {})).textContent = v.name + " — made here";
    markerLayer.appendChild(prodMarker);

    if (v.find_lat != null && v.find_lon != null) {
      var find = project(v.find_lon, v.find_lat);
      var line = el("line", { x1: prod[0], y1: prod[1], x2: find[0], y2: find[1], class: "journey-line", "data-i": i });
      markerLayer.appendChild(line);
      var findMarker = el("rect", {
        "data-cx": find[0], "data-cy": find[1],
        class: "marker marker-find", "data-i": i, fill: COLORS.found,
      });
      findMarker.appendChild(el("title", {})).textContent = v.name + " — found here";
      markerLayer.appendChild(findMarker);
    }
  });

  // --- Legend, built from the same color/shape constants as the markers ---
  var legend = document.createElement("div");
  legend.className = "map-legend";
  function legendItem(label, shapeFn, color) {
    var span = document.createElement("span");
    var icon = el("svg", { viewBox: "0 0 16 16", width: 14, height: 14, class: "legend-swatch" });
    icon.appendChild(shapeFn(color));
    span.appendChild(icon);
    span.appendChild(document.createTextNode(label));
    legend.appendChild(span);
  }
  legendItem("Made here", function (color) {
    return el("circle", { cx: 8, cy: 8, r: BASE_R + 1, fill: color, stroke: COLORS.ring, "stroke-width": RING_WIDTH });
  }, COLORS.made);
  legendItem("Found here", function (color) {
    var side = BASE_SQUARE;
    return el("rect", { x: 8 - side / 2, y: 8 - side / 2, width: side, height: side, rx: 2, ry: 2, fill: color, stroke: COLORS.ring, "stroke-width": RING_WIDTH });
  }, COLORS.found);

  // --- Info caption ---
  var info = document.createElement("div");
  info.className = "map-info";
  info.textContent = "Click a vessel on the map, or a row in the table below, to see its journey. Scroll to zoom, drag to pan.";
  container.appendChild(info);
  container.appendChild(legend);

  // --- Zoom / pan state ---
  var view = { x: 0, y: 0, k: 1 };
  var fittedScale = 1;

  function fitToData() {
    var pad = 8; // degrees
    var a = project(lonMin - pad, latMax + pad);
    var b = project(lonMax + pad, latMin - pad);
    var bw = b[0] - a[0], bh = b[1] - a[1];
    var cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
    var k = Math.min((WORLD_W * 0.92) / bw, (WORLD_H * 0.92) / bh);
    k = Math.max(MIN_SCALE, Math.min(k, MAX_SCALE));
    fittedScale = k;
    view = { x: WORLD_W / 2 - cx * k, y: WORLD_H / 2 - cy * k, k: k };
    applyView();
  }

  function applyView() {
    var k = view.k;
    zoomLayer.setAttribute("transform", "translate(" + view.x + "," + view.y + ") scale(" + k + ")");

    markerLayer.querySelectorAll(".marker").forEach(function (m) {
      var active = m.classList.contains("active");
      var mul = active ? SELECTED_SCALE : 1;
      var ringW = (active ? RING_WIDTH_SELECTED : RING_WIDTH) / k;
      m.setAttribute("stroke", active ? COLORS.selected : COLORS.ring);
      m.setAttribute("stroke-width", ringW);
      if (m.tagName.toLowerCase() === "circle") {
        m.setAttribute("r", (BASE_R * mul) / k);
      } else {
        var side = (BASE_SQUARE * mul) / k;
        var cx = parseFloat(m.getAttribute("data-cx")), cy = parseFloat(m.getAttribute("data-cy"));
        m.setAttribute("x", cx - side / 2);
        m.setAttribute("y", cy - side / 2);
        m.setAttribute("width", side);
        m.setAttribute("height", side);
        m.setAttribute("rx", 2 / k);
        m.setAttribute("ry", 2 / k);
      }
    });

    markerLayer.querySelectorAll(".journey-line").forEach(function (l) {
      l.style.strokeWidth = (l.classList.contains("active") ? 2 : 1.25) / k;
    });

    countryLayer.querySelectorAll(".country").forEach(function (c) {
      c.style.strokeWidth = 1 / k;
    });
    coastlineLayer.style.strokeWidth = 1.25 / k;

    ancientLabelLayer.querySelectorAll(".label-ancient").forEach(function (t) {
      var x = parseFloat(t.getAttribute("data-x")), y = parseFloat(t.getAttribute("data-y"));
      t.setAttribute("x", x + 8 / k);
      t.setAttribute("y", y - 6 / k);
      t.style.fontSize = (11 / k) + "px";
      t.style.strokeWidth = (4 / k) + "px";
    });

    // Modern labels are faint orientation only -- once zoomed in past the
    // default regional view they'd collide with the ancient place names,
    // so they're hidden rather than left to overlap.
    modernLabelLayer.style.display = k < fittedScale - 0.001 ? "" : "none";
    modernLabelLayer.querySelectorAll(".label-modern").forEach(function (t) {
      t.style.fontSize = (10 / k) + "px";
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
