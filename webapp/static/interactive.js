(function () {
  // Click a table header to sort by that column.
  document.querySelectorAll(".table-wrap table").forEach(function (table) {
    var headers = table.querySelectorAll("thead th");
    headers.forEach(function (th, index) {
      th.classList.add("sortable");
      th.addEventListener("click", function () {
        sortTable(table, index, th);
      });
    });
  });

  function sortTable(table, index, th) {
    var tbody = table.querySelector("tbody");
    var rows = Array.prototype.slice.call(tbody.querySelectorAll("tr"));
    var dir = th.getAttribute("data-dir") === "asc" ? "desc" : "asc";
    table.querySelectorAll("thead th").forEach(function (h) {
      h.removeAttribute("data-dir");
    });
    th.setAttribute("data-dir", dir);

    function rawValue(row) {
      var cell = row.children[index];
      return cell ? cell.textContent.trim() : "";
    }

    var numeric = rows.every(function (row) {
      var v = rawValue(row).replace(/[^0-9.\-]/g, "");
      return v !== "" && !isNaN(v);
    });

    rows.sort(function (a, b) {
      var va = rawValue(a);
      var vb = rawValue(b);
      if (numeric) {
        va = parseFloat(va.replace(/[^0-9.\-]/g, "")) || 0;
        vb = parseFloat(vb.replace(/[^0-9.\-]/g, "")) || 0;
      }
      if (va < vb) return dir === "asc" ? -1 : 1;
      if (va > vb) return dir === "asc" ? 1 : -1;
      return 0;
    });

    rows.forEach(function (row) {
      tbody.appendChild(row);
    });
  }

  // Fade each top-level section in as it scrolls into view.
  if ("IntersectionObserver" in window) {
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("in-view");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 }
    );
    document.querySelectorAll("main > *").forEach(function (el) {
      el.classList.add("reveal");
      observer.observe(el);
    });
  }
})();
