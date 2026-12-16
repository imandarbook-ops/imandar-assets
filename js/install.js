/**
 * install.js
 * The Play Store style install flow for the Imandar Book PWA.
 *
 * Three steps, in order:
 *   1. Download every real app file while showing true byte progress. This also
 *      warms the browser cache so the installed app opens instantly.
 *   2. Fire the browser's native install dialog.
 *   3. Wait until the browser confirms the app is really installed, then swap
 *      the buttons to the green Open state.
 */

// The path where the Flutter PWA lives. Same origin so install works from here.
var APP_PATH = "/app/";

// Key used to remember the real measured app size in this browser.
var APP_SIZE_CACHE_KEY = "imandarBookPwaSizeBytes";

// Package name Android gave the installed app. Chrome lists it on the
// chrome://webapks page as Package name, it starts with org.chromium.webapk.
// and it is the same for every phone that installs this app. With this set,
// the Open button launches the installed app directly through Android.
// Chrome refuses to jump from a site to an app of the same site without it.
var ANDROID_WEBAPK_PACKAGE = "org.chromium.webapk.a608b7b9c21f49555_v2";

// Register a tiny pass-through service worker so the browser treats this page
// as an installable app. It caches nothing, so there is no stale screen risk.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(function () {});
}

var deferredInstallPrompt = null;
var isAppleDevice = /iphone|ipad|ipod/i.test(navigator.userAgent);
// iPadOS 13 and later report themselves as a Mac, so touch points give it away.
var isAppleTablet = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
var isApple = isAppleDevice || isAppleTablet;
// Only Safari exposes Add to Home Screen. Chrome, Firefox, Edge and Opera on
// iOS all share the same engine but none of them offer it.
var isAppleSafari = isApple && !/crios|fxios|edgios|opt\//i.test(navigator.userAgent);
var runningInsideInstalledApp = window.matchMedia("(display-mode: standalone)").matches
  || window.navigator.standalone === true;
var installFlowActive = false;
var activeDownloadController = null;

// Safari puts Share in the bottom toolbar on iPhone, not the top right where
// most copied instructions send people. Naming the position is the difference
// between a user finishing and giving up.
var ADD_TO_HOME_STEPS =
  '<span class="step-row"><span class="step-num">1</span>Tap the <b>Share</b> button at the <b>bottom</b> of Safari</span>' +
  '<span class="step-row"><span class="step-num">2</span>Scroll down and tap <b>Add to Home Screen</b></span>' +
  '<span class="step-row"><span class="step-num">3</span>Tap <b>Add</b>, then open Imandar Book from your Home Screen</span>';

var SAFARI_REQUIRED_STEPS =
  'Only <b>Safari</b> can install apps on iPhone.' +
  '<span class="step-row"><span class="step-num">1</span>Open the browser menu</span>' +
  '<span class="step-row"><span class="step-num">2</span>Choose <b>Open in Safari</b></span>' +
  '<span class="step-row"><span class="step-num">3</span>Tap <b>Install</b> again</span>';

// If the app is already installed and launched at the root, send it into the app.
if (runningInsideInstalledApp) { window.location.replace(APP_PATH); }

var overlay = document.getElementById("overlay");
var progressFill = document.getElementById("progress-fill");
var progressMb = document.getElementById("progress-mb");
var progressPct = document.getElementById("progress-pct");
var sheetStatus = document.getElementById("sheet-status");
var sheetCancel = document.getElementById("sheet-cancel");
var sheetInstall = document.getElementById("sheet-install");
var iosSteps = document.getElementById("ios-steps");
var progressBlock = document.getElementById("progress-block");
var installButtons = Array.prototype.slice.call(document.querySelectorAll("[data-install]"));

// The button always starts as Install. It only becomes Open when the browser
// itself confirms the app is really installed, never from a remembered flag.
var isAppInstalled = false;
var installedDuringThisVisit = false;
var sheetWasClosedByUser = false;

function formatMegabytes(bytes) {
  return (bytes / (1024 * 1024)).toFixed(1);
}

function buildAndroidIntentUrl() {
  var pageScheme = window.location.protocol.replace(":", "");
  var fullAppUrl = window.location.origin + APP_PATH;
  var packagePart = ANDROID_WEBAPK_PACKAGE ? ";package=" + ANDROID_WEBAPK_PACKAGE : "";
  return "intent://" + window.location.host + APP_PATH +
    "#Intent;scheme=" + pageScheme +
    ";action=android.intent.action.VIEW" +
    packagePart +
    ";S.browser_fallback_url=" + encodeURIComponent(fullAppUrl) + ";end";
}

function openInstalledApp() {
  var isAndroidDevice = /android/i.test(navigator.userAgent);

  // A normal same site link would only navigate this browser tab. On Android
  // the installed app registers itself for the /app/ scope, so firing an
  // intent opens the real app window, exactly like tapping its icon on the
  // home screen. If nothing answers the intent, the fallback URL opens here.
  if (isAndroidDevice) {
    window.location.href = buildAndroidIntentUrl();
    return;
  }

  // Desktop and iPhone browsers do not let a web page force open the
  // installed app window, so the app URL opens in this tab instead.
  window.location.href = APP_PATH;
}

// Swap the Install buttons to the green Open state, Play Store style.
function showOpenButtons() {
  installButtons.forEach(function (button) {
    button.textContent = "Open";
    button.classList.add("btn-open");
  });
}

function showInstallButtons() {
  installButtons.forEach(function (button) {
    button.textContent = "Install";
    button.classList.remove("btn-open");
  });
}

// Once the real download size is known it replaces the placeholder size stats.
function updateVisibleAppSize(totalBytes) {
  if (!totalBytes) return;
  var sizeText = formatMegabytes(totalBytes) + " MB";
  var mobileSizeStat = document.getElementById("m-size");
  var desktopSizeStat = document.getElementById("d-size");
  var iosSizeStat = document.getElementById("as-size");
  if (mobileSizeStat) mobileSizeStat.textContent = sizeText;
  if (desktopSizeStat) desktopSizeStat.textContent = sizeText;
  if (iosSizeStat) iosSizeStat.textContent = sizeText;
}

try {
  var cachedSizeBytes = parseInt(localStorage.getItem(APP_SIZE_CACHE_KEY) || "", 10);
  if (!isNaN(cachedSizeBytes) && cachedSizeBytes > 0) updateVisibleAppSize(cachedSizeBytes);
} catch (error) {}

// Ask the browser whether the app is really installed right now. This works
// on Chrome for Android because the app manifest lists itself in
// related_applications. The check repeats shortly after load since Android
// needs a few seconds to register a brand new install.
function refreshInstalledStateFromBrowser() {
  if (!navigator.getInstalledRelatedApps) return;
  if (installFlowActive) return;
  navigator.getInstalledRelatedApps().then(function (relatedApps) {
    if (installFlowActive) return;
    var reallyInstalled = relatedApps && relatedApps.length > 0;
    if (reallyInstalled) {
      isAppInstalled = true;
      showOpenButtons();
    } else if (!installedDuringThisVisit) {
      isAppInstalled = false;
      showInstallButtons();
    }
  }).catch(function () {});
}
refreshInstalledStateFromBrowser();
setTimeout(refreshInstalledStateFromBrowser, 3000);
setTimeout(refreshInstalledStateFromBrowser, 10000);

// Chrome only fires this while the app is NOT installed, so it doubles as the
// signal that a previously installed app has been uninstalled.
window.addEventListener("beforeinstallprompt", function (event) {
  event.preventDefault();
  deferredInstallPrompt = event;
  if (isAppInstalled) {
    isAppInstalled = false;
    installedDuringThisVisit = false;
    showInstallButtons();
  }
});

// Fires whenever the app gets installed, including installs from the browser menu.
window.addEventListener("appinstalled", function () {
  isAppInstalled = true;
  installedDuringThisVisit = true;
  if (!installFlowActive) showOpenButtons();
});

// Runs up to workerLimit downloads at the same time so the install feels fast.
async function runWithConcurrency(taskCount, workerLimit, taskRunner) {
  var nextTaskIndex = 0;
  var workers = [];
  var workerTotal = Math.max(1, Math.min(workerLimit, taskCount));
  for (var workerSlot = 0; workerSlot < workerTotal; workerSlot++) {
    workers.push((async function () {
      while (nextTaskIndex < taskCount) {
        var currentTaskIndex = nextTaskIndex;
        nextTaskIndex = nextTaskIndex + 1;
        await taskRunner(currentTaskIndex);
      }
    })());
  }
  await Promise.all(workers);
}

// The deploy pipeline writes download_manifest.json next to the app. It
// lists every real file of the current build with its exact size on disk,
// so the progress bar shows true megabytes from the first moment.
async function getRealDownloadPlan() {
  try {
    var manifestResponse = await fetch(APP_PATH + "download_manifest.json", { cache: "no-store" });
    if (manifestResponse.ok) {
      var manifestData = await manifestResponse.json();
      if (manifestData && manifestData.files && manifestData.files.length > 0) {
        return manifestData.files.map(function (fileEntry) {
          return { url: APP_PATH + fileEntry.path, bytes: fileEntry.bytes || 0 };
        });
      }
    }
  } catch (error) {}

  // Older deploys without the manifest: read the file list from the Flutter
  // service worker instead, sizes get measured over the network.
  try {
    var response = await fetch(APP_PATH + "flutter_service_worker.js", { cache: "no-store" });
    if (!response.ok) return null;
    var workerSource = await response.text();
    var resourcesIndex = workerSource.indexOf("RESOURCES");
    if (resourcesIndex === -1) return null;
    var openBraceIndex = workerSource.indexOf("{", resourcesIndex);
    var closeBraceIndex = workerSource.indexOf("}", openBraceIndex);
    if (openBraceIndex === -1 || closeBraceIndex === -1) return null;
    var resourcesBlock = workerSource.slice(openBraceIndex, closeBraceIndex + 1);
    var keyMatches = resourcesBlock.match(/"([^"]+)"\s*:/g);
    if (!keyMatches) return null;
    return keyMatches.map(function (rawKey) {
      var assetKey = rawKey.replace(/"/g, "").replace(/\s*:$/, "");
      return { url: assetKey === "/" ? APP_PATH : APP_PATH + assetKey, bytes: 0 };
    });
  } catch (error) {
    return null;
  }
}

// Shows the real size of the current build in the size stats on page load.
function refreshRealAppSize() {
  fetch(APP_PATH + "download_manifest.json", { cache: "no-store" })
    .then(function (manifestResponse) { return manifestResponse.ok ? manifestResponse.json() : null; })
    .then(function (manifestData) {
      if (!manifestData || !manifestData.files) return;
      var totalBytes = 0;
      manifestData.files.forEach(function (fileEntry) { totalBytes += fileEntry.bytes || 0; });
      if (totalBytes > 0) {
        updateVisibleAppSize(totalBytes);
        try { localStorage.setItem(APP_SIZE_CACHE_KEY, String(totalBytes)); } catch (error) {}
      }
    })
    .catch(function () {});
}
refreshRealAppSize();

// Polls the browser's own install registry until Android reports the app as
// really installed, which is the same moment the installing notification in
// the status bar completes. Gives up after maxWaitMs so the flow never hangs.
async function waitForRealInstallation(maxWaitMs) {
  if (!navigator.getInstalledRelatedApps) return false;
  var pollEveryMs = 1500;
  var waitedMs = 0;
  while (waitedMs <= maxWaitMs) {
    try {
      var relatedApps = await navigator.getInstalledRelatedApps();
      if (relatedApps && relatedApps.length > 0) return true;
    } catch (error) {
      return false;
    }
    await new Promise(function (resolveWait) { setTimeout(resolveWait, pollEveryMs); });
    waitedMs += pollEveryMs;
  }
  return false;
}

// Compressed responses hide their size, so ask the server for the first byte
// only. The content-range answer reveals the real full size of the file.
async function readSizeFromRangeProbe(assetUrl, abortSignal) {
  if (abortSignal && abortSignal.aborted) return 0;
  var probeController = ("AbortController" in window) ? new AbortController() : null;
  try {
    var probeResponse = await fetch(assetUrl, {
      method: "GET",
      cache: "no-store",
      headers: { "Range": "bytes=0-0" },
      signal: probeController ? probeController.signal : abortSignal
    });
    if (probeResponse.status === 206) {
      var contentRange = probeResponse.headers.get("content-range") || "";
      var totalMatch = contentRange.match(/\/(\d+)\s*$/);
      if (probeResponse.body && probeResponse.body.cancel) probeResponse.body.cancel().catch(function () {});
      if (totalMatch) return parseInt(totalMatch[1], 10) || 0;
      return 0;
    }
    // The server ignored the range request, stop it before it sends the whole file.
    if (probeController) probeController.abort();
    return 0;
  } catch (error) {
    return 0;
  }
}

// The deploy manifest already carries exact sizes. Any file without one is
// measured with a HEAD request, then a one byte range probe for servers
// that hide sizes behind compression.
async function fillMissingAssetSizes(downloadPlan, abortSignal) {
  var unknownIndexes = [];
  downloadPlan.forEach(function (planEntry, planIndex) {
    if (!planEntry.bytes) unknownIndexes.push(planIndex);
  });
  if (unknownIndexes.length === 0) return;
  await runWithConcurrency(unknownIndexes.length, 8, async function (listIndex) {
    var planIndex = unknownIndexes[listIndex];
    if (abortSignal && abortSignal.aborted) return;
    try {
      var headResponse = await fetch(downloadPlan[planIndex].url, { method: "HEAD", cache: "no-store", signal: abortSignal });
      var contentLength = parseInt(headResponse.headers.get("content-length") || "", 10);
      if (!isNaN(contentLength) && contentLength > 0) {
        downloadPlan[planIndex].bytes = contentLength;
        return;
      }
    } catch (error) {}
    downloadPlan[planIndex].bytes = await readSizeFromRangeProbe(downloadPlan[planIndex].url, abortSignal);
  });
}

// Downloads every real app file while counting the actual bytes that arrive
// from the network. Those bytes drive the progress bar, and the downloads
// also warm the browser cache so the installed app opens instantly.
async function downloadAssetsWithRealProgress(downloadPlan, abortSignal, onProgress) {
  await fillMissingAssetSizes(downloadPlan, abortSignal);

  var knownBytesTotal = 0;
  var knownAssetCount = 0;
  downloadPlan.forEach(function (planEntry) {
    if (planEntry.bytes > 0) { knownBytesTotal += planEntry.bytes; knownAssetCount += 1; }
  });
  var averageAssetSize = knownAssetCount > 0 ? Math.round(knownBytesTotal / knownAssetCount) : 256 * 1024;

  var expectedAssetBytes = downloadPlan.map(function (planEntry) {
    return planEntry.bytes > 0 ? planEntry.bytes : averageAssetSize;
  });
  var totalBytes = expectedAssetBytes.reduce(function (sum, value) { return sum + value; }, 0);
  var receivedBytes = 0;

  onProgress(receivedBytes, totalBytes);

  await runWithConcurrency(downloadPlan.length, 4, async function (assetIndex) {
    if (abortSignal && abortSignal.aborted) return;
    var actualAssetBytes = 0;
    try {
      var assetResponse = await fetch(downloadPlan[assetIndex].url, { cache: "reload", signal: abortSignal });
      if (assetResponse.body && assetResponse.body.getReader) {
        var reader = assetResponse.body.getReader();
        while (true) {
          var chunk = await reader.read();
          if (chunk.done) break;
          actualAssetBytes += chunk.value.byteLength;
          receivedBytes += chunk.value.byteLength;
          if (actualAssetBytes > expectedAssetBytes[assetIndex]) {
            totalBytes += actualAssetBytes - expectedAssetBytes[assetIndex];
            expectedAssetBytes[assetIndex] = actualAssetBytes;
          }
          onProgress(receivedBytes, totalBytes);
        }
      } else {
        var responseBuffer = await assetResponse.arrayBuffer();
        actualAssetBytes = responseBuffer.byteLength;
        receivedBytes += actualAssetBytes;
      }
      // Replace this file's estimate with its real size so the total stays truthful.
      totalBytes += actualAssetBytes - expectedAssetBytes[assetIndex];
      expectedAssetBytes[assetIndex] = actualAssetBytes;
      onProgress(receivedBytes, totalBytes);
    } catch (error) {
      if (abortSignal && abortSignal.aborted) return;
      // One failed file should not break the install, account it as finished.
      var remainingForAsset = expectedAssetBytes[assetIndex] - actualAssetBytes;
      if (remainingForAsset > 0) receivedBytes += remainingForAsset;
      onProgress(receivedBytes, totalBytes);
    }
  });

  if (abortSignal && abortSignal.aborted) return null;
  onProgress(totalBytes, totalBytes);
  return { totalBytes: totalBytes };
}

var lastProgressRenderTime = 0;
function renderProgress(receivedBytes, totalBytes) {
  if (!totalBytes) return;
  var percent = Math.min(100, Math.floor((receivedBytes / totalBytes) * 100));
  progressFill.style.width = percent + "%";
  progressPct.textContent = percent + "%";
  progressMb.textContent = formatMegabytes(Math.min(receivedBytes, totalBytes)) + " MB / " + formatMegabytes(totalBytes) + " MB";
}

function renderProgressThrottled(receivedBytes, totalBytes) {
  var now = Date.now();
  if (receivedBytes < totalBytes && now - lastProgressRenderTime < 80) return;
  lastProgressRenderTime = now;
  renderProgress(receivedBytes, totalBytes);
}

function finishInstall(measuredTotalBytes) {
  installFlowActive = false;
  isAppInstalled = true;
  installedDuringThisVisit = true;
  if (measuredTotalBytes) {
    try { localStorage.setItem(APP_SIZE_CACHE_KEY, String(measuredTotalBytes)); } catch (error) {}
    updateVisibleAppSize(measuredTotalBytes);
  }
  showOpenButtons();
  if (!sheetWasClosedByUser) {
    renderProgress(measuredTotalBytes || 1, measuredTotalBytes || 1);
    sheetStatus.textContent = "Installed";
    setTimeout(function () { overlay.classList.remove("open"); }, 1200);
  }
  sheetWasClosedByUser = false;
}

var lastDownloadTotalBytes = null;

async function startInstall() {
  // Once installed, the same button becomes Open and launches the app.
  if (runningInsideInstalledApp || isAppInstalled) { openInstalledApp(); return; }

  // A flow is already running, just bring its sheet back.
  if (installFlowActive) { overlay.classList.add("open"); return; }

  // Safari is the only iOS browser with Add to Home Screen, so anyone else
  // has to switch before the flow can go anywhere.
  if (isApple && !isAppleSafari) {
    overlay.classList.add("open");
    sheetCancel.textContent = "Close";
    sheetInstall.style.display = "none";
    progressBlock.style.display = "none";
    iosSteps.style.display = "block";
    iosSteps.innerHTML = SAFARI_REQUIRED_STEPS;
    sheetStatus.textContent = "Open this page in Safari";
    return;
  }

  // iPhone skips the download completely. iOS gives the Home Screen app its
  // own empty storage, so nothing downloaded in Safari is ever reused by the
  // installed app. Showing the steps immediately saves data and time.
  if (isApple) {
    overlay.classList.add("open");
    sheetCancel.style.display = "none";
    sheetInstall.style.display = "none";
    progressBlock.style.display = "none";
    iosSteps.style.display = "block";
    iosSteps.innerHTML = ADD_TO_HOME_STEPS;
    sheetStatus.textContent = "Add it to your Home Screen";
    return;
  }

  // The browser has not offered install yet, for example right after an
  // uninstall, so ask the user to reload and try again.
    if (!deferredInstallPrompt && !isApple) {
    // No install prompt on Android means this browser cannot install at all,
    // so send the user to Chrome instead of a reload dead end.
    if (/android/i.test(navigator.userAgent) && typeof window.showBrowserEscapeScreen === "function") {
      window.showBrowserEscapeScreen("This browser cannot install the app. Open it in Chrome to install.");
      return;
    }
    overlay.classList.add("open");
    sheetCancel.textContent = "Close";
    sheetInstall.style.display = "none";
    progressBlock.style.display = "none";
    iosSteps.style.display = "none";
    sheetStatus.textContent = "Please reload the page, then tap Install again.";
    return;
  }

  // Step 1 of the sequence: download every real app file first, exactly
  // like the Play Store download phase. Nothing installs during this step,
  // so however fast the user opens the app later, everything is cached.
  installFlowActive = true;
  sheetWasClosedByUser = false;
  activeDownloadController = ("AbortController" in window) ? new AbortController() : null;
  overlay.classList.add("open");
  sheetCancel.textContent = "Cancel";
  sheetInstall.style.display = "none";
  progressBlock.style.display = "block";
  iosSteps.style.display = "none";
  sheetStatus.textContent = "Preparing download...";
  progressFill.style.width = "0%";
  progressPct.textContent = "0%";
  progressMb.textContent = "0.0 MB";

  var downloadResult = null;
  try {
    var downloadPlan = await getRealDownloadPlan();
    if (downloadPlan && downloadPlan.length > 0) {
      downloadResult = await downloadAssetsWithRealProgress(
        downloadPlan,
        activeDownloadController ? activeDownloadController.signal : undefined,
        function (receivedBytes, totalBytes) {
          if (sheetStatus.textContent !== "Downloading...") sheetStatus.textContent = "Downloading...";
          renderProgressThrottled(receivedBytes, totalBytes);
        }
      );
    }
  } catch (error) {
    downloadResult = null;
  }

  // Cancelled during the download. Nothing was installed, so the page
  // simply stays on Install and the partial download is discarded.
  if (activeDownloadController && activeDownloadController.signal.aborted) {
    activeDownloadController = null;
    installFlowActive = false;
    return;
  }
  activeDownloadController = null;
  lastDownloadTotalBytes = downloadResult ? downloadResult.totalBytes : null;
  renderProgress(lastDownloadTotalBytes || 1, lastDownloadTotalBytes || 1);

  var hasFreshActivation = false;
  try {
    hasFreshActivation = navigator.userActivation ? navigator.userActivation.isActive === true : false;
  } catch (error) {
    hasFreshActivation = false;
  }

  if (hasFreshActivation) {
    await runNativeInstall();
  } else {
    sheetStatus.textContent = "Download complete";
    sheetInstall.style.display = "inline-block";
    overlay.classList.add("open");
  }
}

// Steps 2 and 3: fire the native install dialog, then wait until the
// browser reports the app as really installed before showing Open.
async function runNativeInstall() {
  // There is no install dialog on iOS, so this path has nothing to do there
  // and must not overwrite the Add to Home Screen instructions.
  if (isApple) return;

  sheetInstall.style.display = "none";

  var pendingPrompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  if (!pendingPrompt) {
    sheetStatus.textContent = "Please reload the page, then tap Install again.";
    installFlowActive = false;
    return;
  }

  var choice = null;
  try {
    pendingPrompt.prompt();
    choice = await pendingPrompt.userChoice;
  } catch (error) {
    choice = null;
  }

  // Dismissed. Everything is already downloaded, so a retry is instant.
  if (!choice || choice.outcome !== "accepted") {
    installFlowActive = false;
    overlay.classList.remove("open");
    return;
  }

  if (!sheetWasClosedByUser) sheetStatus.textContent = "Installing...";
  await waitForRealInstallation(45000);
  finishInstall(lastDownloadTotalBytes);
}

installButtons.forEach(function (button) {
  button.addEventListener("click", function () {
    startInstall();
  });
});

sheetInstall.addEventListener("click", runNativeInstall);

sheetCancel.addEventListener("click", function () {
  if (installFlowActive && activeDownloadController) {
    // Cancel during the download really cancels, nothing is installed yet.
    sheetWasClosedByUser = true;
    activeDownloadController.abort();
  }
  overlay.classList.remove("open");
});

overlay.addEventListener("click", function (event) {
  if (event.target === overlay && !installFlowActive) {
    overlay.classList.remove("open");
  }
});

// Every Share control opens the device's native share sheet with the app
// link. Browsers without a share sheet fall back to copying the link.
var SHARE_URL = "https://app.imandar.in";
var SHARE_TITLE = "Imandar Book";
var shareButtons = Array.prototype.slice.call(document.querySelectorAll("[data-share]"));

shareButtons.forEach(function (shareButton) {
  shareButton.addEventListener("click", function () {
    if (navigator.share) {
      navigator.share({ title: SHARE_TITLE, url: SHARE_URL }).catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(SHARE_URL).then(function () {
        var previousMarkup = shareButton.innerHTML;
        shareButton.innerHTML = "Link copied";
        setTimeout(function () { shareButton.innerHTML = previousMarkup; }, 1600);
      }).catch(function () {});
    }
  });
});
