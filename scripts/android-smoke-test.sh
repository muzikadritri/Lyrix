#!/usr/bin/env bash
# Smoke test for the Android app on a running emulator (or a USB device).
# Installs the APK, launches it, opens the main screens through deep links and
# by tapping, saves a screenshot of each, and fails if Lyrix crashes or dies.
#
#   scripts/android-smoke-test.sh <Lyrix.apk> <output dir>
#
# CI runs it inside reactivecircus/android-emulator-runner (android.yml). The
# output dir gets the screenshots plus logcat.txt (the app's log) and
# crash.txt (Android's crash buffer) for debugging.
set -uo pipefail

APK=${1:?usage: android-smoke-test.sh <apk> <output dir>}
OUT=${2:?usage: android-smoke-test.sh <apk> <output dir>}
PKG=app.lyrix.mobile
mkdir -p "$OUT"
LOG="$OUT/logcat.txt"

step() { echo "::group::$*"; }
endstep() { echo "::endgroup::"; }

adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do sleep 2; done

step "Prepare the device"
adb shell input keyevent KEYCODE_WAKEUP || true
adb shell wm dismiss-keyguard || true
adb shell svc power stayon true || true
adb shell settings put system screen_off_timeout 1800000 || true
# A slow emulator can show "<app> isn't responding" for the system launcher, which
# covers every screenshot. Test devices hide those dialogs.
adb shell settings put global hide_error_dialogs 1 || true
# Dark mode first, like the iOS CI screenshots; light mode at the end.
adb shell cmd uimode night yes || true
adb shell wm size
adb shell wm density
adb shell getprop ro.build.version.release
endstep

step "Install $APK"
adb install -r "$APK" || { echo "::error::adb install failed"; exit 1; }
adb shell dumpsys package "$PKG" | grep -E 'versionCode|versionName|targetSdk|permission' | sed 's/^ */  /' | head -40
endstep

adb logcat -c || true
adb logcat -c -b crash || true
adb logcat -v time > "$OUT/logcat-all.txt" 2>&1 &
LOGCAT_PID=$!

finish() {
  kill "$LOGCAT_PID" 2>/dev/null || true
  adb logcat -d -b crash > "$OUT/crash.txt" 2>/dev/null || true
  # Keep the app's own lines (by pid) plus crash reports in logcat.txt.
  local pid
  pid=$(adb shell pidof "$PKG" 2>/dev/null | tr -d '\r')
  grep -E "\(\s*${pid:-NOPID}\)|AndroidRuntime|ReactNative|$PKG" "$OUT/logcat-all.txt" > "$LOG" 2>/dev/null || true
}
trap finish EXIT

# Lines that explain a crash or a dead process (no pipes into `grep -q`: with
# pipefail an early-exiting grep would hide a match).
crash_report() {
  adb logcat -d -b crash > "$OUT/crash.txt" 2> /dev/null || true
  echo "--- crash buffer (last 80 lines)"
  tail -80 "$OUT/crash.txt"
  echo "--- FATAL EXCEPTION / AndroidRuntime"
  grep -E -A40 'FATAL EXCEPTION' "$OUT/logcat-all.txt" | head -120 || true
  echo "--- the system on $PKG"
  grep -E "$PKG" "$OUT/logcat-all.txt" | grep -E 'ActivityManager|ActivityTaskManager|died|ANR|crash|Fatal|kill' | tail -40 || true
  echo "--- JavaScript errors"
  grep -E 'E/ReactNativeJS|ReactNativeJS.*(Error|Exception)' "$OUT/logcat-all.txt" | tail -40 || true
}

crashed() {
  # A Java/Kotlin crash ("FATAL EXCEPTION" from AndroidRuntime, which names the
  # process on the next line) or a native one (a tombstone in the crash buffer).
  local buf fatal
  buf=$(adb logcat -d -b crash 2> /dev/null || true)
  if [[ "$buf" == *"$PKG"* ]]; then return 0; fi
  fatal=$(grep -E -A2 'FATAL EXCEPTION' "$OUT/logcat-all.txt" 2> /dev/null || true)
  if [[ "$fatal" == *"Process: $PKG"* ]]; then return 0; fi
  return 1
}

check() {
  if crashed; then
    echo "::error::Lyrix crashed ($1)"
    adb exec-out screencap -p > "$OUT/99-crash.png" 2> /dev/null || true
    crash_report
    exit 1
  fi
  if [ -z "$(adb shell pidof "$PKG" 2> /dev/null | tr -d '\r')" ]; then
    echo "::error::Lyrix is no longer running ($1)"
    adb exec-out screencap -p > "$OUT/99-not-running.png" 2> /dev/null || true
    crash_report
    echo "--- last 120 log lines"
    tail -120 "$OUT/logcat-all.txt"
    exit 1
  fi
  echo "ok: $1"
}

# Tap "Wait" on an "isn't responding" dialog if one is showing anyway.
dismiss_anr() {
  local xml xy
  adb shell rm -f /sdcard/lyrix-ui.xml; adb shell uiautomator dump /sdcard/lyrix-ui.xml > /dev/null 2>&1 || return 0
  xml=$(adb exec-out cat /sdcard/lyrix-ui.xml 2> /dev/null)
  [[ "$xml" == *"isn't responding"* ]] || return 0
  xy=$(echo "$xml" | grep -oE '<node [^>]*text="Wait"[^>]*>' | head -1 |
    grep -oE 'bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' |
    sed -E 's/bounds="\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]"/\1 \2 \3 \4/' |
    awk '{ printf "%d %d\n", ($1 + $3) / 2, ($2 + $4) / 2 }')
  echo "dismissing an \"isn't responding\" dialog"
  # shellcheck disable=SC2086
  if [ -n "$xy" ]; then adb shell input tap $xy; else adb shell input keyevent KEYCODE_BACK; fi
  sleep 1
}

shot() {
  dismiss_anr
  adb exec-out screencap -p > "$OUT/$1.png"
  echo "screenshot $1.png ($(wc -c < "$OUT/$1.png") bytes)"
}

open_url() {
  # Quoted for the device shell, so links with "&" survive.
  adb shell "am start -W -a android.intent.action.VIEW -d '$1' $PKG" > /dev/null
}

# Every text and content description on screen (WebView content included), one per line.
screen_text() {
  adb shell rm -f /sdcard/lyrix-ui.xml; adb shell uiautomator dump /sdcard/lyrix-ui.xml > /dev/null 2>&1 || return 0
  adb exec-out cat /sdcard/lyrix-ui.xml 2> /dev/null | grep -oE '(text|content-desc)="[^"]+"' | sed -E 's/^(text|content-desc)="(.*)"$/\2/' | awk 'NF' | head -80
}

# Bounds centre of the first view whose testID (exposed as resource-id) or
# accessibility label matches; prints "x y" or nothing.
find_view() {
  adb shell rm -f /sdcard/lyrix-ui.xml; adb shell uiautomator dump /sdcard/lyrix-ui.xml > /dev/null 2>&1 || return 1
  adb exec-out cat /sdcard/lyrix-ui.xml 2> /dev/null |
    grep -oE "<node [^>]*(resource-id|content-desc)=\"$1[^>]*>" | head -1 |
    grep -oE 'bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' |
    sed -E 's/bounds="\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]"/\1 \2 \3 \4/' |
    awk '{ printf "%d %d\n", ($1 + $3) / 2, ($2 + $4) / 2 }'
}

tap_view() {
  local xy
  for _ in 1 2 3; do
    xy=$(find_view "$1")
    if [ -n "$xy" ]; then
      # shellcheck disable=SC2086
      adb shell input tap $xy
      return 0
    fi
    sleep 2
  done
  return 1
}

step "Launch"
COMPONENT=$(adb shell cmd package resolve-activity --brief "$PKG" | tr -d '\r' | tail -1)
echo "Launcher activity: $COMPONENT"
adb shell am start -W -n "$COMPONENT"
# Release JS bundle start-up, then the charts load over the network.
sleep 20
check "launch"
shot 01-home
endstep

step "Search"
open_url "lyrix://search"
sleep 4
check "search deep link"
shot 02-search
if tap_view 'search-input'; then
  sleep 1
  adb shell input text 'adele'
  sleep 6
  adb shell input keyevent KEYCODE_BACK # hide the keyboard
  sleep 1
  check "search results"
  shot 03-search-results
else
  echo "::warning::search field not found; skipped typing a query"
fi
endstep

step "Lyrics player"
open_url "lyrix://"
sleep 4
dismiss_anr
if tap_view 'card-' || tap_view 'Number 1\.' || tap_view 'track-row-'; then
  sleep 10
  check "open lyrics"
  shot 04-lyrics
  adb shell input keyevent KEYCODE_BACK
  sleep 2
  check "back from lyrics"
  shot 05-home-mini-player
else
  echo "::warning::no song card found (charts offline?); opening the empty player instead"
  open_url "lyrix://player"
  sleep 4
  check "player deep link"
  shot 04-player
  adb shell input keyevent KEYCODE_BACK
  sleep 2
fi
endstep

step "Full song (YouTube's player, real network)"
# Opens a song with a YouTube link through the deep link (no API key needed).
# The page identifies the app to YouTube (Referer https://app.lyrix.mobile);
# without that, YouTube's player shows error 153.
open_url "lyrix://song?q=rick%20astley%20never%20gonna%20give%20you%20up&youtube=dQw4w9WgXcQ"
sleep 25
check "full song"
shot 10-full-song
# Lyrix logs each YouTube player event ("[youtube] <id> state state=1" = playing).
# (The UI dump can't help here: uiautomator never sees an idle UI while a video plays.)
full_song_state() {
  local events
  events=$(grep -E 'ReactNativeJS.*\[youtube\] dQw4w9WgXcQ' "$OUT/logcat-all.txt" || true)
  if [[ "$events" == *"code="* ]]; then
    echo "::warning::YouTube's player reported an error: $(echo "$events" | grep 'code=' | tail -1)"
  elif [[ "$events" == *"state=1"* ]]; then
    echo "ok: the full song is playing in YouTube's player (the lyrics follow it)"
    return 0
  elif [[ "$events" == *"ready"* ]]; then
    echo "YouTube's player is ready but not playing yet"
  else
    echo "no YouTube player events yet"
  fi
  return 1
}
if ! full_song_state; then
  # Like a user would: press play (Lyrix forwards it to YouTube's player).
  tap_view 'play-button' && echo "tapped play"
  sleep 15
  shot 11-full-song-after-play
  full_song_state || echo "::warning::the full song did not play (see 11-full-song-after-play.png and the log below)"
else
  sleep 10
  shot 11-full-song-later
fi
echo "--- the WebView in the view hierarchy (class, flags, bounds)"
adb shell dumpsys activity top 2> /dev/null | grep -E 'WebView|RNCWebView' | head -10 || true
adb shell dumpsys webviewupdate 2> /dev/null | grep -E 'Current WebView package|versionName' | head -3 || true
echo "--- YouTube player events and WebView console"
grep -E 'ReactNativeJS.*\[youtube\]|chromium.*CONSOLE|cr_media|MediaCodec.*(error|Error)' "$OUT/logcat-all.txt" | tail -40 || true
adb shell input keyevent KEYCODE_BACK
sleep 2
check "back from the full song"
shot 12-mini-player-full-song
endstep

step "Library and settings"
open_url "lyrix://library"
sleep 3
check "library"
shot 06-library
open_url "lyrix://settings"
sleep 3
check "settings"
shot 07-settings
endstep

step "Account and light mode"
open_url "lyrix://account"
sleep 3
check "account"
shot 08-account
adb shell input keyevent KEYCODE_BACK
sleep 2
adb shell cmd uimode night no || true
sleep 3
check "light mode"
shot 09-settings-light
endstep

check "end of smoke test"
JS_ERRORS=$(grep -c 'E/ReactNativeJS' "$OUT/logcat-all.txt" 2>/dev/null || true)
echo "JS errors logged: ${JS_ERRORS:-0}"
grep 'E/ReactNativeJS' "$OUT/logcat-all.txt" | head -20 || true
echo "Lyrix ran through the smoke test without crashing."
