/**
 * Escape screen for browsers that cannot install the PWA.
 *
 * Two layers of detection. Known in app and third party browsers are caught
 * instantly by user agent. Browsers that copy Chrome's user agent, like the
 * WhatsApp in app browser and Chrome Custom Tabs, are caught by capability:
 * real Chrome fires beforeinstallprompt within a few seconds, anything that
 * never does cannot install, so it gets the screen too.
 */
(function () {
  var currentUrl = window.location.href;
  var userAgent = navigator.userAgent || "";

  var isInstagram = /instagram/i.test(userAgent);
  var isFacebook = /FBAN|FBAV|FB_IAB|FB4A|FBIOS/i.test(userAgent);
  var isWhatsApp = /whatsapp/i.test(userAgent);
  var isSnapchat = /snapchat/i.test(userAgent);
  var isGenericAndroidWebView = /android/i.test(userAgent) && /;\s*wv\)/i.test(userAgent);
  var isInAppBrowser = isInstagram || isFacebook || isWhatsApp || isSnapchat || isGenericAndroidWebView;

  var isAndroidDevice = /android/i.test(userAgent);
  var isAppleDevice = /iphone|ipad|ipod/i.test(userAgent);
  var isRunningStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;

  var isOtherAndroidBrowser = /SamsungBrowser|EdgA|OPR|Opera|Firefox|UCBrowser|MiuiBrowser|HeyTapBrowser|VivoBrowser|DuckDuckGo|YaBrowser/i.test(userAgent);
  var looksLikeAndroidChrome = isAndroidDevice && /Chrome\/\d/.test(userAgent) &&
    !isGenericAndroidWebView && !isOtherAndroidBrowser && !isInAppBrowser;
  var isAppleSafari = isAppleDevice && !isInAppBrowser && !/CriOS|FxiOS|EdgiOS|OPT\/|DuckDuckGo|YaBrowser/i.test(userAgent);

  var targetBrowserName = isAppleDevice ? "Safari" : "Chrome";
  var detectedBrowserLabel = "this browser";
  if (isWhatsApp) detectedBrowserLabel = "WhatsApp";
  else if (isInstagram) detectedBrowserLabel = "Instagram";
  else if (isFacebook) detectedBrowserLabel = "Facebook";
  else if (isSnapchat) detectedBrowserLabel = "Snapchat";

  var screenIsShowing = false;
  var installPromptSeen = false;

  var APP_NAME = "Imandar Book";
  var APP_DEVELOPER = "Imandar";
  var APP_RATING = "4.6";
  var APP_REVIEWS = "1K reviews";
  var APP_DOWNLOADS = "10K+";
  var APP_AGE = "12+";
  var SCREENSHOTS = [
    "screenshots/screenshot-1.png",
    "screenshots/screenshot-2.png",
    "screenshots/screenshot-3.png",
    "screenshots/screenshot-4.png",
    "screenshots/screenshot-5.png"
  ];

  function buildChromeIntentUrl() {
    var urlWithoutScheme = currentUrl.replace(/^https?:\/\//, "");
    return "intent://" + urlWithoutScheme +
      "#Intent;scheme=https;action=android.intent.action.VIEW;" +
      "category=android.intent.category.BROWSABLE;package=com.android.chrome;end";
  }

  function buildDefaultBrowserIntentUrl() {
    var urlWithoutScheme = currentUrl.replace(/^https?:\/\//, "");
    return "intent://" + urlWithoutScheme +
      "#Intent;scheme=https;action=android.intent.action.VIEW;" +
      "category=android.intent.category.BROWSABLE;end";
  }

  function escapeToRealBrowser() {
    if (isAndroidDevice) {
      window.location.href = buildChromeIntentUrl();
      setTimeout(function () {
        window.location.href = buildDefaultBrowserIntentUrl();
      }, 700);
    } else if (isAppleDevice) {
      window.location.href = "x-safari-" + currentUrl;
    }
  }

  function copyLinkToClipboard(feedbackElement) {
    function markCopied() {
      feedbackElement.textContent = "Link copied. Open " + targetBrowserName + " and paste it in the address bar.";
      feedbackElement.style.display = "block";
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(currentUrl).then(markCopied).catch(function () {
        legacyCopy(feedbackElement, markCopied);
      });
    } else {
      legacyCopy(feedbackElement, markCopied);
    }
  }

  function legacyCopy(feedbackElement, onDone) {
    try {
      var tempField = document.createElement("textarea");
      tempField.value = currentUrl;
      tempField.style.position = "fixed";
      tempField.style.opacity = "0";
      document.body.appendChild(tempField);
      tempField.focus();
      tempField.select();
      document.execCommand("copy");
      document.body.removeChild(tempField);
      onDone();
    } catch (error) {
      feedbackElement.textContent = "Copy this link and open it in " + targetBrowserName + ": " + currentUrl;
      feedbackElement.style.display = "block";
    }
  }

  function menuInstruction() {
    if (!isInAppBrowser) {
      return "If the button does not work, tap <b>Copy link instead</b>, open " +
        targetBrowserName + ", and paste it in the address bar.";
    }
    if (isAppleDevice) {
      return "Tip: tap the <b>compass</b> icon at the bottom, or the <b>&#8943;</b> menu, and choose <b>Open in Safari</b>.";
    }
    return "Tip: you can also tap the <b>&#8942;</b> menu at the top right and choose <b>Open in Chrome</b>.";
  }

  var CHROME_ICON =
    '<svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true">' +
    '<circle cx="24" cy="24" r="8" fill="#2196f3"/>' +
    '<path fill="#ffc107" d="M44 14H24a10 10 0 0 1 8.66 15l-9 15.9A24 24 0 0 0 44 14z"/>' +
    '<path fill="#4caf50" d="M13 32 3 14a24 24 0 0 0 20.7 34l9-15.9A10 10 0 0 1 13 32z"/>' +
    '<path fill="#f44336" d="M24 14h20A24 24 0 0 0 3 14l7.6 13.7A10 10 0 0 1 24 14z"/>' +
    '<circle cx="24" cy="24" r="10" fill="#fff"/><circle cx="24" cy="24" r="7" fill="#2196f3"/>' +
    '</svg>';

  function buildScreenshotStrip() {
    var items = "";
    for (var index = 0; index < SCREENSHOTS.length; index++) {
      items += '<img class="be-shot" src="' + SCREENSHOTS[index] +
        '" alt="Imandar Book screenshot" loading="lazy" onerror="this.style.display=\'none\'" />';
    }
    return '<div class="be-shots">' + items + "</div>";
  }

  function showEscapeScreen(customWarning) {
    if (screenIsShowing) return;
    screenIsShowing = true;
    try { document.body.style.overflow = "hidden"; } catch (error) {}

    var warningText = customWarning || (isInAppBrowser
      ? "You are viewing inside " + detectedBrowserLabel + ". Install is not available here."
      : "This browser cannot install the app. " + targetBrowserName + " is required.");

    var styleTag = document.createElement("style");
    styleTag.id = "be-style";
    styleTag.textContent =
      "@keyframes beFade { from { opacity: 0; } to { opacity: 1; } }" +
      "#be-overlay { position: fixed; inset: 0; z-index: 999999; background: #fff; overflow-y: auto;" +
      " font-family: 'Roboto', Arial, sans-serif; animation: beFade .25s ease; -webkit-tap-highlight-color: transparent; }" +
      "#be-inner { max-width: 440px; margin: 0 auto; padding: 28px 22px 36px; }" +
      ".be-warn { display: flex; align-items: center; gap: 8px; background: #fff8e1; border: 1px solid #ffe6a0;" +
      " color: #7a5c00; font-size: 13px; font-weight: 500; border-radius: 12px; padding: 11px 14px; margin-bottom: 22px; }" +
      ".be-head { display: flex; align-items: center; gap: 16px; }" +
      ".be-icon { width: 68px; height: 68px; border-radius: 16px; box-shadow: 0 1px 4px rgba(0,0,0,.14); flex: 0 0 auto; }" +
      ".be-title { font-size: 21px; font-weight: 700; color: #1f1f1f; line-height: 1.2; }" +
      ".be-dev { font-size: 14px; color: #01875f; font-weight: 500; margin-top: 3px; }" +
      ".be-meta { font-size: 12px; color: #80868b; margin-top: 2px; }" +
      ".be-stats { display: flex; align-items: stretch; margin: 22px 0 6px; text-align: center; }" +
      ".be-stat { flex: 1; }" +
      ".be-stat .top { font-size: 14px; font-weight: 700; color: #1f1f1f; display: flex; align-items: center; justify-content: center; gap: 3px; }" +
      ".be-stat .sub { font-size: 11px; color: #5f6368; margin-top: 4px; }" +
      ".be-div { width: 1px; background: #e8eaed; margin: 4px 0; }" +
      ".be-age-box { border: 1.4px solid #5f6368; border-radius: 4px; padding: 0 5px; font-size: 12px; color: #3c4043; }" +
      ".be-shots { display: flex; gap: 10px; overflow-x: auto; padding: 18px 0 6px; -webkit-overflow-scrolling: touch; scrollbar-width: none; }" +
      ".be-shots::-webkit-scrollbar { display: none; }" +
      ".be-shot { height: 188px; border-radius: 12px; border: 1px solid #eee; flex: 0 0 auto; }" +
      ".be-cta { margin-top: 24px; }" +
      ".be-primary { width: 100%; display: flex; align-items: center; justify-content: center; gap: 10px;" +
      " background: #01875f; color: #fff; border: none; border-radius: 26px; padding: 16px; font-size: 16px;" +
      " font-weight: 600; cursor: pointer; box-shadow: 0 3px 10px rgba(1,135,95,.28); }" +
      ".be-primary:active { background: #016b4c; }" +
      ".be-secondary { width: 100%; margin-top: 12px; background: #fff; color: #01875f; border: 1.4px solid #01875f;" +
      " border-radius: 26px; padding: 14px; font-size: 15px; font-weight: 500; cursor: pointer; }" +
      ".be-feedback { display: none; margin-top: 14px; font-size: 13px; color: #188038; text-align: center; word-break: break-all; }" +
      ".be-hint { margin-top: 16px; font-size: 12px; color: #80868b; text-align: center; line-height: 1.55; }" +
      ".be-safe { margin-top: 20px; text-align: center; font-size: 11px; color: #9aa0a6; }";
    document.head.appendChild(styleTag);

    var overlay = document.createElement("div");
    overlay.id = "be-overlay";
    overlay.innerHTML =
      '<div id="be-inner">' +
        '<div class="be-warn"><span>&#9888;</span><span>' + warningText + "</span></div>" +
        '<div class="be-head">' +
          '<img class="be-icon" src="icon.png" alt="Imandar Book" />' +
          "<div>" +
            '<div class="be-title">' + APP_NAME + "</div>" +
            '<div class="be-dev">' + APP_DEVELOPER + "</div>" +
            '<div class="be-meta">Contains ads &middot; In app purchases</div>' +
          "</div>" +
        "</div>" +
        '<div class="be-stats">' +
          '<div class="be-stat"><div class="top">' + APP_RATING + ' <span style="color:#5f6368">&#9733;</span></div>' +
            '<div class="sub">' + APP_REVIEWS + "</div></div>" +
          '<div class="be-div"></div>' +
          '<div class="be-stat"><div class="top">' + APP_DOWNLOADS + '</div><div class="sub">Downloads</div></div>' +
          '<div class="be-div"></div>' +
          '<div class="be-stat"><div class="top"><span class="be-age-box">' + APP_AGE + '</span></div><div class="sub">Rated for ' + APP_AGE + "</div></div>" +
        "</div>" +
        buildScreenshotStrip() +
        '<div class="be-cta">' +
          '<button class="be-primary" id="be-open" type="button">' + CHROME_ICON + " Open in " + targetBrowserName + "</button>" +
          '<button class="be-secondary" id="be-copy" type="button">Copy link instead</button>' +
          '<p class="be-feedback" id="be-feedback"></p>' +
          '<p class="be-hint">' + menuInstruction() + "</p>" +
        "</div>" +
        '<div class="be-safe">Secure &middot; Official Imandar Book</div>' +
      "</div>";
    document.body.appendChild(overlay);

    var feedbackElement = document.getElementById("be-feedback");
    document.getElementById("be-open").addEventListener("click", escapeToRealBrowser);
    document.getElementById("be-copy").addEventListener("click", function () {
      copyLinkToClipboard(feedbackElement);
    });
  }

  function hideEscapeScreen() {
    var overlay = document.getElementById("be-overlay");
    if (overlay) overlay.parentNode.removeChild(overlay);
    var styleTag = document.getElementById("be-style");
    if (styleTag) styleTag.parentNode.removeChild(styleTag);
    try { document.body.style.overflow = ""; } catch (error) {}
    screenIsShowing = false;
  }

  // Lets install.js route the Install tap here when no install prompt exists.
  window.showBrowserEscapeScreen = showEscapeScreen;

  // Real Chrome proves itself by firing this. If it arrives late on a slow
  // network after the screen appeared, the screen removes itself.
  window.addEventListener("beforeinstallprompt", function () {
    installPromptSeen = true;
    if (screenIsShowing && looksLikeAndroidChrome) hideEscapeScreen();
  });
  window.addEventListener("appinstalled", function () {
    if (screenIsShowing) hideEscapeScreen();
  });

  function decideAndShow() {
    if (isRunningStandalone) return;

    var knownNonInstallBrowser = isAndroidDevice ? !looksLikeAndroidChrome : (isAppleDevice ? !isAppleSafari : false);
    if (knownNonInstallBrowser) {
      showEscapeScreen();
      setTimeout(escapeToRealBrowser, 800);
      return;
    }

    // Looks like Chrome, but WhatsApp's browser and Custom Tabs look the same.
    // Give real Chrome a few seconds to fire the install prompt, then decide.
    if (looksLikeAndroidChrome) {
      setTimeout(function () {
        if (installPromptSeen || window.deferredInstallPrompt) return;
        if (window.isAppInstalled === true) return;
        var installedCheck = navigator.getInstalledRelatedApps
          ? navigator.getInstalledRelatedApps()
          : Promise.resolve([]);
        installedCheck.then(function (relatedApps) {
          if (relatedApps && relatedApps.length > 0) return;
          showEscapeScreen("This browser cannot install the app. Open it in Chrome to install.");
        }).catch(function () {
          showEscapeScreen("This browser cannot install the app. Open it in Chrome to install.");
        });
      }, 3500);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", decideAndShow);
  } else {
    decideAndShow();
  }
})();
