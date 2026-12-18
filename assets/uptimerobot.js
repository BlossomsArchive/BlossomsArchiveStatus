(function () {
  "use strict";

  var SUMMARY_URL =
    "https://raw.githubusercontent.com/MizuiMiduki/BlossomsArchiveStatus/master/history/summary.json";
  var MONITOR_START_DATE = "2026-12-18";
  var summaryCache = null;
  var summaryPromise = null;
  var tooltipEl = null;

  function getBarDays() {
    return window.innerWidth <= 640 ? 30 : 60;
  }

  function fetchSummary() {
    if (summaryCache) return Promise.resolve(summaryCache);
    if (!summaryPromise) {
      summaryPromise = fetch(SUMMARY_URL)
        .then(function (res) {
          if (!res.ok) throw new Error("Failed to load summary.json");
          return res.json();
        })
        .then(function (data) {
          summaryCache = Array.isArray(data) ? data : [];
          return summaryCache;
        })
        .catch(function () {
          summaryPromise = null;
          return [];
        });
    }
    return summaryPromise;
  }

  function ensureTooltip() {
    if (tooltipEl) return tooltipEl;
    tooltipEl = document.createElement("div");
    tooltipEl.className = "ur-tooltip";
    document.body.appendChild(tooltipEl);
    return tooltipEl;
  }

  function showTooltip(bar, dateStr, statusText) {
    var tip = ensureTooltip();
    tip.innerHTML =
      '<span class="ur-tooltip-date">' +
      dateStr +
      '</span><span class="ur-tooltip-status">' +
      statusText +
      "</span>";
    tip.classList.add("visible");
    var rect = bar.getBoundingClientRect();
    var tipWidth = tip.offsetWidth || 140;
    var centerX = rect.left + rect.width / 2;
    var minX = tipWidth / 2 + 10;
    var maxX = window.innerWidth - tipWidth / 2 - 10;
    var clampedX = Math.max(minX, Math.min(maxX, centerX));
    tip.style.left = clampedX + "px";
    tip.style.top = rect.top - 8 + "px";
  }

  function hideTooltip() {
    if (tooltipEl) tooltipEl.classList.remove("visible");
  }

  function formatDateYMD(date) {
    var y = date.getUTCFullYear();
    var m = String(date.getUTCMonth() + 1).padStart(2, "0");
    var d = String(date.getUTCDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function getSelectedRange() {
    var checked = document.querySelector('main form input[name="d"]:checked');
    return checked ? checked.value : "week";
  }

  function getRangeMetrics(site, range) {
    if (range === "day") return { uptime: site.uptimeDay, time: site.timeDay };
    if (range === "week") return { uptime: site.uptimeWeek, time: site.timeWeek };
    if (range === "month") return { uptime: site.uptimeMonth, time: site.timeMonth };
    if (range === "year") return { uptime: site.uptimeYear, time: site.timeYear };
    return { uptime: site.uptime, time: site.time };
  }

  function statusLabel(status) {
    if (status === "up") return "正常";
    if (status === "degraded") return "パフォーマンス低下";
    return "停止中";
  }

  function renderBanner(sites) {
    var main = document.querySelector("main.container");
    if (!main || !sites.length) return;

    var liveSection = main.querySelector("section.live-status");
    if (!liveSection) {
      var old = main.querySelector(".ur-banner");
      if (old) old.remove();
      document.body.classList.remove("ur-has-banner");
      return;
    }

    var upCount = 0;
    var downCount = 0;
    var degradedCount = 0;
    sites.forEach(function (s) {
      if (s.status === "up") upCount++;
      else if (s.status === "degraded") degradedCount++;
      else downCount++;
    });

    var state = "up";
    var titleHtml = 'すべてのシステムは<span class="ur-hl-up">正常に稼働</span>しています';
    if (downCount === sites.length) {
      state = "down";
      titleHtml = '<span class="ur-hl-down">大規模な障害</span>が発生しています';
    } else if (downCount > 0) {
      state = "partial";
      titleHtml = '一部のシステムで<span class="ur-hl-partial">障害が発生</span>しています';
    } else if (degradedCount > 0) {
      state = "partial";
      titleHtml = '一部のシステムで<span class="ur-hl-partial">パフォーマンス低下</span>が発生しています';
    }

    var banner = main.querySelector(".ur-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.className = "ur-banner";
      var header = main.querySelector("header");
      if (header && header.nextSibling) {
        main.insertBefore(banner, header.nextSibling);
      } else {
        main.insertBefore(banner, main.firstChild);
      }
    }

    banner.innerHTML =
      '<div class="ur-banner-left">' +
      '<span class="ur-pulse ' +
      state +
      '" aria-hidden="true"></span>' +
      '<p class="ur-banner-title">' +
      titleHtml +
      "</p>" +
      "</div>" +
      '<span class="ur-banner-meta">' +
      upCount +
      " / " +
      sites.length +
      " 正常稼働中</span>";

    document.body.classList.add("ur-has-banner");
  }

  function buildBars(site, days, link) {
    var wrap = document.createElement("div");
    wrap.className = "ur-bars-wrap";

    var dailyDown = site.dailyMinutesDown || {};
    var today = new Date();
    var todayStr = formatDateYMD(today);

    var knownDates = Object.keys(dailyDown).sort();
    var earliestDate =
      knownDates.length && knownDates[0] < MONITOR_START_DATE
        ? knownDates[0]
        : MONITOR_START_DATE;

    for (var i = days - 1; i >= 0; i--) {
      var d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
      var key = formatDateYMD(d);
      var minsDown = Number(dailyDown[key] || 0);
      var isToday = key === todayStr;

      var bar = document.createElement("span");
      var cls = "nodata";
      var tipStatus = "計測データなし";

      if (key >= earliestDate || isToday) {
        if (isToday && site.status === "down") {
          cls = "down";
          tipStatus = minsDown > 0 ? "停止中（ダウン " + minsDown + " 分）" : "現在停止中";
        } else if (isToday && site.status === "degraded") {
          cls = "degraded";
          tipStatus = "パフォーマンス低下";
        } else if (minsDown >= 30) {
          cls = "down";
          var pctMajor = Math.max(0, ((1440 - minsDown) / 1440) * 100).toFixed(2);
          tipStatus = "稼働率 " + pctMajor + "%（ダウン " + minsDown + " 分）";
        } else if (minsDown > 0) {
          cls = "degraded";
          var pctMinor = Math.max(0, ((1440 - minsDown) / 1440) * 100).toFixed(2);
          tipStatus = "稼働率 " + pctMinor + "%（ダウン " + minsDown + " 分）";
        } else {
          cls = "up";
          tipStatus = "稼働率 100%（障害なし）";
        }
      }

      bar.className = "ur-bar " + cls;
      (function (b, ds, st) {
        b.addEventListener("mouseenter", function () {
          showTooltip(b, ds, st);
        });
        b.addEventListener("mouseleave", hideTooltip);
        b.addEventListener("click", function () {
          hideTooltip();
          if (link) link.click();
        });
      })(bar, key, tipStatus);

      wrap.appendChild(bar);
    }

    return wrap;
  }

  function enhanceRows(sites) {
    var liveSection = document.querySelector("section.live-status");
    if (!liveSection || !sites.length) return;

    var siteBySlug = {};
    sites.forEach(function (s) {
      siteBySlug[s.slug] = s;
    });

    var range = getSelectedRange();
    var days = getBarDays();
    var articles = liveSection.querySelectorAll("article");

    articles.forEach(function (article) {
      var h4 = article.querySelector("h4");
      var link = h4 ? h4.querySelector("a") : null;
      if (!h4 || !link) return;

      var href = link.getAttribute("href") || "";
      var match = href.match(/\/history\/([^/?#]+)/);
      if (!match) return;
      var slug = match[1];
      var site = siteBySlug[slug];
      if (!site) return;

      var metrics = getRangeMetrics(site, range);

      if (article.classList.contains("ur-enhanced")) {
        var uptimeEl = h4.querySelector(".ur-site-uptime");
        var rtEl = h4.querySelector(".ur-site-rt");
        if (uptimeEl) uptimeEl.textContent = metrics.uptime || "-";
        if (rtEl) rtEl.textContent = metrics.time > 0 ? metrics.time + " ms" : "応答なし";
        var legendMid = article.querySelector(".ur-bars-legend-mid");
        if (legendMid) legendMid.textContent = "稼働率 " + (metrics.uptime || "-");
        return;
      }

      // Mark Svelte's stat divs to hide them without detaching Svelte-owned nodes
      Array.prototype.forEach.call(article.children, function (child) {
        if (child.tagName === "DIV") {
          child.classList.add("ur-raw-stat");
        }
      });

      // Enhance <h4> in-place without moving Svelte-owned elements
      h4.classList.add("ur-h4");
      link.classList.add("ur-site-name");

      var sep = document.createElement("span");
      sep.className = "ur-site-sep";
      sep.textContent = "|";
      h4.appendChild(sep);

      var uptimeSpan = document.createElement("span");
      uptimeSpan.className = "ur-site-uptime " + site.status;
      uptimeSpan.textContent = metrics.uptime || "-";
      h4.appendChild(uptimeSpan);

      var rtSpan = document.createElement("span");
      rtSpan.className = "ur-site-rt";
      rtSpan.textContent = metrics.time > 0 ? metrics.time + " ms" : "応答なし";
      h4.appendChild(rtSpan);

      var pill = document.createElement("span");
      pill.className = "ur-status-pill " + site.status;
      pill.innerHTML = '<span class="ur-dot" aria-hidden="true"></span>' + statusLabel(site.status);
      h4.appendChild(pill);

      // Append UptimeRobot daily bars + legend
      var bars = buildBars(site, days, link);
      article.appendChild(bars);

      var legend = document.createElement("div");
      legend.className = "ur-bars-legend";
      legend.innerHTML =
        "<span>" +
        days +
        '日前</span><span class="ur-bars-legend-line"></span><span class="ur-bars-legend-mid">稼働率 ' +
        (metrics.uptime || "-") +
        '</span><span class="ur-bars-legend-line"></span><span>今日</span>';
      article.appendChild(legend);

      article.classList.add("ur-enhanced");
    });

    // Listen for timeframe radio changes
    var form = document.querySelector("main form");
    if (form && !form.dataset.urBound) {
      form.dataset.urBound = "1";
      form.addEventListener("change", function () {
        enhanceRows(sites);
      });
    }
  }

  var scheduled = false;
  function runEnhance() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () {
      scheduled = false;
      var liveSection = document.querySelector("section.live-status");
      if (!liveSection) {
        var old = document.querySelector(".ur-banner");
        if (old) old.remove();
        document.body.classList.remove("ur-has-banner");
        return;
      }
      fetchSummary().then(function (sites) {
        renderBanner(sites);
        enhanceRows(sites);
      });
    });
  }

  function init() {
    runEnhance();
    var target = document.getElementById("sapper") || document.body;
    if (window.MutationObserver && target) {
      var observer = new MutationObserver(function () {
        runEnhance();
      });
      observer.observe(target, { childList: true, subtree: true });
    }
    window.addEventListener("scroll", hideTooltip, { passive: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
