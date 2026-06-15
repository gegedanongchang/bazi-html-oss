(function () {
  "use strict";

  var COPY_RULE = "强制规则：你不得自行判断某年是什么干支或十神。凡涉及具体年份，必须引用我提供的年份数据作为依据；如果你发现自己记不清某年信息，必须回到我给出的表格中查找，不能凭模型记忆补全。";
  var STORAGE_KEY = "bazi_oss_html_records_v1";
  var EIGHT_CHAR_SECT_LATE_ZI_NEXT_DAY = 1;
  var YUN_SECT_DAY_AND_SHICHEN = 1;
  var UNKNOWN_HOUR_FALLBACK = 12;

  var selectedRecordId = null;
  var toastTimer = null;

  var dom = {
    chartView: document.getElementById("chartView"),
    recordsView: document.getElementById("recordsView"),
    chartNav: document.getElementById("chartNav"),
    recordsNav: document.getElementById("recordsNav"),
    calendarType: document.getElementById("calendarType"),
    gender: document.getElementById("gender"),
    year: document.getElementById("year"),
    month: document.getElementById("month"),
    day: document.getElementById("day"),
    leapMonth: document.getElementById("leapMonth"),
    leapMonthRow: document.getElementById("leapMonthRow"),
    hour: document.getElementById("hour"),
    saveChart: document.getElementById("saveChart"),
    chartName: document.getElementById("chartName"),
    calculateButton: document.getElementById("calculateButton"),
    recordsList: document.getElementById("recordsList"),
    toast: document.getElementById("toast"),
    recordDialog: document.getElementById("recordDialog"),
    recordDialogTitle: document.getElementById("recordDialogTitle"),
    copyRecordButton: document.getElementById("copyRecordButton"),
    deleteRecordButton: document.getElementById("deleteRecordButton"),
    deleteDialog: document.getElementById("deleteDialog"),
    deleteDialogText: document.getElementById("deleteDialogText"),
    confirmDeleteButton: document.getElementById("confirmDeleteButton")
  };

  init();

  function init() {
    buildHourOptions();
    bindEvents();
    renderRecords();
  }

  function bindEvents() {
    dom.chartNav.addEventListener("click", function () {
      showView("chart");
    });
    dom.recordsNav.addEventListener("click", function () {
      showView("records");
    });
    dom.calendarType.addEventListener("change", syncLeapMonth);
    dom.calculateButton.addEventListener("click", calculateCopyAndMaybeSave);
    dom.copyRecordButton.addEventListener("click", copySelectedRecord);
    dom.deleteRecordButton.addEventListener("click", askDeleteSelectedRecord);
    dom.confirmDeleteButton.addEventListener("click", deleteSelectedRecord);
  }

  function buildHourOptions() {
    appendOption(dom.hour, "-1", "未知");
    for (var i = 0; i < 24; i++) {
      appendOption(dom.hour, String(i), i + "时");
    }
  }

  function appendOption(select, value, label) {
    var option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
  }

  function syncLeapMonth() {
    var isLunar = dom.calendarType.value === "lunar";
    dom.leapMonth.disabled = !isLunar;
    dom.leapMonthRow.classList.toggle("disabled", !isLunar);
    if (!isLunar) {
      dom.leapMonth.checked = false;
    }
  }

  function showView(name) {
    var chart = name === "chart";
    dom.chartView.classList.toggle("hidden", !chart);
    dom.recordsView.classList.toggle("hidden", chart);
    dom.chartNav.classList.toggle("active", chart);
    dom.recordsNav.classList.toggle("active", !chart);
    dom.chartNav.setAttribute("aria-current", chart ? "page" : "false");
    dom.recordsNav.setAttribute("aria-current", chart ? "false" : "page");
    if (!chart) {
      renderRecords();
    }
  }

  function calculateCopyAndMaybeSave() {
    try {
      var input = readInput();
      var result = calculate(input);
      copyResult(result);

      if (dom.saveChart.checked) {
        saveRecord({
          id: String(Date.now()) + "-" + Math.random().toString(16).slice(2),
          name: getRecordName(input),
          inputSummary: inputSummary(input),
          result: result,
          createdAt: Date.now()
        });
        renderRecords();
      }
    } catch (error) {
      showToast(error && error.message ? error.message : "排盘失败，请检查输入");
    }
  }

  function readInput() {
    var year = parseNumber(dom.year.value, "出生年");
    var month = parseNumber(dom.month.value, "月份");
    var day = parseNumber(dom.day.value, "日期");
    var hour = parseInt(dom.hour.value, 10);

    if (month < 1 || month > 12) {
      throw new Error("月份必须在1到12之间");
    }
    if (day < 1 || day > 31) {
      throw new Error("日期必须在1到31之间");
    }

    return {
      isLunar: dom.calendarType.value === "lunar",
      leapMonth: dom.calendarType.value === "lunar" && dom.leapMonth.checked,
      male: dom.gender.value === "male",
      year: year,
      month: month,
      day: day,
      hour: hour
    };
  }

  function parseNumber(value, label) {
    var trimmed = String(value || "").trim();
    if (!trimmed) {
      throw new Error(label + "不能为空");
    }
    if (!/^\d+$/.test(trimmed)) {
      throw new Error(label + "必须是数字");
    }
    return parseInt(trimmed, 10);
  }

  function calculate(input) {
    var effectiveHour = input.hour < 0 ? UNKNOWN_HOUR_FALLBACK : input.hour;
    var lunar = input.isLunar
      ? Lunar.fromYmdHms(input.year, input.leapMonth ? -input.month : input.month, input.day, effectiveHour, 0, 0)
      : Solar.fromYmdHms(input.year, input.month, input.day, effectiveHour, 0, 0).getLunar();
    var solar = lunar.getSolar();
    var eightChar = lunar.getEightChar();
    eightChar.setSect(EIGHT_CHAR_SECT_LATE_ZI_NEXT_DAY);

    var genderCode = input.male ? 1 : 0;
    var yun = eightChar.getYun(genderCode, YUN_SECT_DAY_AND_SHICHEN);
    var startSolar = yun.getStartSolar();
    var daYunArray = yun.getDaYun(8);
    var out = [];

    appendHeader(out, input, solar, lunar, eightChar, yun, startSolar);
    appendPillars(out, eightChar);
    appendDaYunAndLiuNian(out, eightChar.getDayGan(), daYunArray);

    return out.join("");
  }

  function appendHeader(out, input, solar, lunar, eightChar, yun, startSolar) {
    out.push("八字基础信息\n");
    out.push("性别：", input.male ? "男" : "女", "\n");
    out.push(
      "输入：",
      input.isLunar ? "农历" : "公历",
      input.leapMonth && input.isLunar ? "闰月 " : " ",
      input.year,
      "年",
      input.month,
      "月",
      input.day,
      "日 ",
      input.hour < 0 ? "时辰未知" : input.hour + "时",
      "\n"
    );
    if (input.hour < 0) {
      out.push("公历：", solar.toYmd(), " 时辰未知\n");
      out.push("农历：", lunar.getYear(), "年", Math.abs(lunar.getMonth()), "月", lunar.getDay(), "日 时辰未知\n");
      out.push("时辰说明：时辰未知，本盘按午时近似计算。\n");
    } else {
      out.push("公历：", solar.toYmdHms(), "\n");
      out.push("农历：", lunar.toString(), "\n");
    }
    out.push("子时规则：23:00后按第二天日柱\n");
    out.push("八字：", eightChar.getYear(), " ", eightChar.getMonth(), " ", eightChar.getDay(), " ", eightChar.getTime(), "\n");
    out.push("日元：", eightChar.getDayGan(), "\n");
    out.push(
      "起运：",
      startSolar.getYear(),
      "年起运（出生后",
      yun.getStartYear(),
      "年",
      yun.getStartMonth(),
      "个月",
      yun.getStartDay(),
      "天",
      yun.getStartHour(),
      "小时，",
      startSolar.toYmd(),
      "）\n\n"
    );
  }

  function appendPillars(out, eightChar) {
    out.push("四柱与十神\n");
    appendPillar(out, "年柱", eightChar.getYearGan(), eightChar.getYearZhi(), eightChar.getYearShiShenGan(), eightChar.getYearHideGan(), eightChar.getYearShiShenZhi());
    appendPillar(out, "月柱", eightChar.getMonthGan(), eightChar.getMonthZhi(), eightChar.getMonthShiShenGan(), eightChar.getMonthHideGan(), eightChar.getMonthShiShenZhi());
    appendPillar(out, "日柱", eightChar.getDayGan(), eightChar.getDayZhi(), "日主", eightChar.getDayHideGan(), eightChar.getDayShiShenZhi());
    appendPillar(out, "时柱", eightChar.getTimeGan(), eightChar.getTimeZhi(), eightChar.getTimeShiShenGan(), eightChar.getTimeHideGan(), eightChar.getTimeShiShenZhi());
    out.push("\n");
  }

  function appendPillar(out, label, ganValue, zhiValue, ganShiShen, hideGan, hideShiShen) {
    out.push(label, "：", ganValue, zhiValue, "，天干", ganValue, "=", ganShiShen, "，", zhiValue, "藏干：");
    appendHiddenGan(out, hideGan, hideShiShen);
    out.push("\n");
  }

  function appendDaYunAndLiuNian(out, dayGan, daYunArray) {
    out.push("大运\n");
    for (var i = 1; i <= 7 && i < daYunArray.length; i++) {
      var daYun = daYunArray[i];
      var daYunGanZhi = daYun.getGanZhi();
      out.push(
        daYun.getStartYear(),
        "-",
        daYun.getEndYear(),
        " ",
        daYunGanZhi,
        "运｜",
        gan(daYunGanZhi),
        "=",
        shiShen(dayGan, gan(daYunGanZhi)),
        "｜",
        zhi(daYunGanZhi),
        "藏"
      );
      appendGanZhiHiddenGan(out, dayGan, zhi(daYunGanZhi));
      out.push("\n");
    }

    out.push("\n流年\n");
    for (var j = 1; j <= 7 && j < daYunArray.length; j++) {
      var period = daYunArray[j];
      var periodGanZhi = period.getGanZhi();
      out.push(period.getStartYear(), "-", period.getEndYear(), " ", periodGanZhi, "运\n");

      var liuNianArray = period.getLiuNian();
      for (var k = 0; k < liuNianArray.length; k++) {
        var liuNian = liuNianArray[k];
        var liuNianGanZhi = liuNian.getGanZhi();
        out.push(
          liuNian.getYear(),
          " ",
          liuNianGanZhi,
          "｜",
          gan(liuNianGanZhi),
          "=",
          shiShen(dayGan, gan(liuNianGanZhi)),
          "｜",
          zhi(liuNianGanZhi),
          "藏"
        );
        appendGanZhiHiddenGan(out, dayGan, zhi(liuNianGanZhi));
        out.push("\n");
      }
      if (j < 7) {
        out.push("\n");
      }
    }
  }

  function appendGanZhiHiddenGan(out, dayGan, zhiValue) {
    var hideGan = LunarUtil.ZHI_HIDE_GAN[zhiValue] || [];
    for (var i = 0; i < hideGan.length; i++) {
      if (i > 0) {
        out.push("、");
      }
      out.push(hideGan[i], "=", shiShen(dayGan, hideGan[i]));
    }
  }

  function appendHiddenGan(out, hideGan, hideShiShen) {
    for (var i = 0; i < hideGan.length; i++) {
      if (i > 0) {
        out.push("、");
      }
      out.push(hideGan[i], "=", hideShiShen[i]);
    }
  }

  function shiShen(dayGan, targetGan) {
    return LunarUtil.SHI_SHEN[dayGan + targetGan];
  }

  function gan(ganZhi) {
    return ganZhi.substring(0, 1);
  }

  function zhi(ganZhi) {
    return ganZhi.substring(1, 2);
  }

  function inputSummary(input) {
    return (input.isLunar ? "农历" : "公历") +
      (input.leapMonth && input.isLunar ? "闰月 " : " ") +
      input.year + "年" + input.month + "月" + input.day + "日 " +
      (input.hour < 0 ? "时辰未知" : input.hour + "时") +
      " " + (input.male ? "男" : "女");
  }

  function getRecordName(input) {
    var name = dom.chartName.value.trim();
    if (name) {
      return name;
    }
    return input.year + "-" + input.month + "-" + input.day + " " + (input.male ? "男" : "女");
  }

  function loadRecords() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var records = raw ? JSON.parse(raw) : [];
      return Array.isArray(records) ? records : [];
    } catch (error) {
      return [];
    }
  }

  function saveRecords(records) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  }

  function saveRecord(record) {
    var records = loadRecords();
    records.push(record);
    saveRecords(records);
    showToast("已保存到本机");
  }

  function renderRecords() {
    var records = loadRecords().sort(function (a, b) {
      var byName = String(a.name || "").localeCompare(String(b.name || ""), "zh-Hans-CN");
      if (byName !== 0) {
        return byName;
      }
      return Number(b.createdAt || 0) - Number(a.createdAt || 0);
    });

    dom.recordsList.innerHTML = "";
    if (!records.length) {
      var empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "还没有保存的盘。";
      dom.recordsList.appendChild(empty);
      return;
    }

    records.forEach(function (record) {
      var button = document.createElement("button");
      button.className = "record-card";
      button.type = "button";
      button.dataset.id = record.id;

      var title = document.createElement("strong");
      title.textContent = record.name || "未命名";
      var summary = document.createElement("span");
      summary.textContent = record.inputSummary || "";
      button.appendChild(title);
      button.appendChild(summary);
      button.addEventListener("click", function () {
        openRecordDialog(record.id);
      });
      dom.recordsList.appendChild(button);
    });
  }

  function openRecordDialog(id) {
    selectedRecordId = id;
    var record = findRecord(id);
    if (!record) {
      showToast("这条记录不存在");
      renderRecords();
      return;
    }
    dom.recordDialogTitle.textContent = record.name || "未命名";
    openDialog(dom.recordDialog);
  }

  function copySelectedRecord() {
    var record = findRecord(selectedRecordId);
    closeDialog(dom.recordDialog);
    if (!record) {
      showToast("这条记录不存在");
      renderRecords();
      return;
    }
    copyResult(record.result);
  }

  function askDeleteSelectedRecord() {
    var record = findRecord(selectedRecordId);
    closeDialog(dom.recordDialog);
    if (!record) {
      showToast("这条记录不存在");
      renderRecords();
      return;
    }
    dom.deleteDialogText.textContent = "删除后无法恢复：" + (record.name || "未命名");
    openDialog(dom.deleteDialog);
  }

  function deleteSelectedRecord() {
    var records = loadRecords();
    var next = records.filter(function (record) {
      return record.id !== selectedRecordId;
    });
    saveRecords(next);
    closeDialog(dom.deleteDialog);
    selectedRecordId = null;
    renderRecords();
    showToast("已删除");
  }

  function findRecord(id) {
    return loadRecords().find(function (record) {
      return record.id === id;
    });
  }

  function copyResult(result) {
    var text = COPY_RULE + "\n\n" + result;
    copyText(text).then(function () {
      showToast("八字基础信息复制好了，去找大模型算算吧");
    }, function () {
      showToast("复制失败，请换个浏览器再试");
    });
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }

    return new Promise(function (resolve, reject) {
      var textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.top = "-1000px";
      textarea.style.left = "-1000px";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      try {
        if (document.execCommand("copy")) {
          resolve();
        } else {
          reject(new Error("copy failed"));
        }
      } catch (error) {
        reject(error);
      } finally {
        document.body.removeChild(textarea);
      }
    });
  }

  function showToast(message) {
    window.clearTimeout(toastTimer);
    dom.toast.textContent = message;
    dom.toast.classList.add("show");
    toastTimer = window.setTimeout(function () {
      dom.toast.classList.remove("show");
    }, 2200);
  }

  function openDialog(dialog) {
    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }
  }

  function closeDialog(dialog) {
    if (dialog.open && typeof dialog.close === "function") {
      dialog.close();
    } else {
      dialog.removeAttribute("open");
    }
  }
})();
